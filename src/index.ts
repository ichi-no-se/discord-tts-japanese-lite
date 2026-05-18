import { Client, Events, GatewayIntentBits, GuildExplicitContentFilter, GuildMember, REST, Routes, SlashCommandBuilder } from 'discord.js';
import { joinVoiceChannel, getVoiceConnection, createAudioPlayer, createAudioResource, StreamType, AudioPlayer, AudioPlayerStatus } from '@discordjs/voice';
import { config } from 'dotenv';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';

config();
const TOKEN = process.env.DISCORD_BOT_TOKEN;
if (!TOKEN) {
	console.error('DISCORD_BOT_TOKEN が設定されていません');
	process.exit(1);
}

const voicesPath = path.join(process.cwd(), 'voices.json');
if (!fs.existsSync(voicesPath)) {
	console.error('voices.json が見つかりません');
	process.exit(1);
}

const voicesJson = JSON.parse(fs.readFileSync(voicesPath, 'utf8'));
const dicPath = voicesJson.dicpath;
const voices = voicesJson.models;
if (!dicPath || !voices) {
	console.error('voices.json の形式が正しくありません');
	process.exit(1);
}

const guildData = new Map<string, { player: AudioPlayer, queue: { text: string, path: string }[] }>();
const userSettings = new Map<string, { voiceId: string }>();

const commands = [
	new SlashCommandBuilder()
		.setName('join')
		.setDescription('ボイスチャンネルに接続します'),
	new SlashCommandBuilder()
		.setName('leave')
		.setDescription('ボイスチャンネルから切断します'),
	new SlashCommandBuilder()
		.setName('say')
		.setDescription('指定したテキストを読み上げます')
		.addStringOption(option =>
			option.setName('text')
				.setDescription('読み上げるテキスト')
				.setRequired(true)),
	new SlashCommandBuilder()
		.setName('clear')
		.setDescription('順番待ちの読み上げを全て消去し，再生を停止します'),
	new SlashCommandBuilder()
		.setName('voice')
		.setDescription('使用する音声を設定します')
		.addStringOption(option => {
			option.setName('character')
				.setDescription('使用する音声')
				.setRequired(true);
			voices.forEach((voice: { id: string, name: string }) => {
				option.addChoices({ name: voice.name, value: voice.id });
			});
			return option;
		}),
].map(command => command.toJSON());


const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });

client.once(Events.ClientReady, async (readyClient) => {
	console.log(`Ready! Logged in as ${readyClient.user.tag}`);
	const rest = new REST({ version: '10' }).setToken(TOKEN);
	try {
		const guilds = readyClient.guilds.cache;
		for (const [guildId, guild] of guilds) {
			await rest.put(
				Routes.applicationGuildCommands(readyClient.user.id, guildId),
				{ body: commands },
			);
			console.log(`Registered commands for guild ${guild.name} (${guildId})`);
		}
	}
	catch (error) {
		console.error('コマンドの登録中にエラー発生：', error);
	}
});

client.login(TOKEN);

client.on(Events.InteractionCreate, async interaction => {
	if (!interaction.isChatInputCommand()) return;
	if (interaction.commandName === 'join') {
		const member = interaction.member as GuildMember;
		if (!member.voice.channel) {
			await interaction.reply({
				content: 'ボイスチャンネルに参加してください',
				ephemeral: true
			});
			return;
		}
		try {
			const connection = joinVoiceChannel({
				channelId: member.voice.channel.id,
				guildId: member.guild.id,
				adapterCreator: member.guild.voiceAdapterCreator,
			});
			let serverData = guildData.get(member.guild.id);
			if (!serverData) {
				const player = createAudioPlayer();
				serverData = {
					player: player,
					queue: []
				};
				guildData.set(member.guild.id, serverData);
				player.on(AudioPlayerStatus.Idle, () => {
					processQueue(member.guild.id);
				})
			}
			connection.subscribe(serverData.player);
			await interaction.reply('ボイスチャンネルに接続しました');
		}
		catch (error) {
			console.error('ボイスチャンネルへの接続中にエラー発生：', error);
			await interaction.reply({
				content: 'ボイスチャンネルへの接続に失敗しました',
				ephemeral: true
			});
		}
	}
	if (interaction.commandName === 'leave') {
		const connection = getVoiceConnection(interaction.guildId!);
		if (!connection) {
			await interaction.reply({
				content: '現在ボイスチャンネルに接続していません',
				ephemeral: true
			});
			return;
		}
		connection.destroy();
		const serverData = guildData.get(interaction.guildId!);
		if (serverData) {
			serverData.queue.forEach(item => {
				if (fs.existsSync(item.path)) {
					try {
						fs.unlinkSync(item.path);
					}
					catch (error) {
						console.error('音声ファイルの削除中にエラー発生：', error);
					}
				}
			});
			guildData.delete(interaction.guildId!);
		}
		await interaction.reply('ボイスチャンネルから切断しました');
	}
	if (interaction.commandName === 'say') {
		const text = interaction.options.getString('text', true).trim();
		if (text.length === 0) {
			await interaction.reply({
				content: '読み上げるテキストを入力してください',
				ephemeral: true
			});
			return;
		}
		const connection = getVoiceConnection(interaction.guildId!);
		if (!connection) {
			await interaction.reply({
				content: '現在ボイスチャンネルに接続していません',
				ephemeral: true
			});
			return;
		}
		try {
			await interaction.reply({ content: `🎙️ 「${text}」と発言中...` });
			const key = makeKey(interaction.guildId!, interaction.user.id);
			const userSetting = userSettings.get(key);
			const targetVoicePath = userSetting ? voices.find((v: { id: string }) => v.id === userSetting.voiceId).path : voices[0].path;
			const safeText = text.replace(/["'`\\]/g, '')
			const localWavPath = path.join(process.cwd(), `output_${Date.now()}.wav`);
			const command = `echo "${safeText}" | open_jtalk -x ${dicPath} -m ${targetVoicePath} -r 1.0 -ow ${localWavPath}`;
			execSync(command);
			const serverData = guildData.get(interaction.guildId!);
			if (serverData) {
				serverData.queue.push({ text, path: localWavPath });
				processQueue(interaction.guildId!);
			}
		}
		catch (error) {
			console.error('テキストの読み上げ中にエラー発生：', error);
			await interaction.editReply({ content: 'テキストの読み上げに失敗しました' });
		}
	}
	if (interaction.commandName === 'clear') {
		const connection = getVoiceConnection(interaction.guildId!);
		if (!connection) {
			await interaction.reply({
				content: '現在ボイスチャンネルに接続していません',
				ephemeral: true
			});
			return;
		}
		const serverData = guildData.get(interaction.guildId!);
		if (serverData) {
			serverData.player.stop();
			serverData.queue.forEach(item => {
				if (fs.existsSync(item.path)) {
					try {
						fs.unlinkSync(item.path);
					}
					catch (error) {
						console.error('音声ファイルの削除中にエラー発生：', error);
					}
				}
			});
			serverData.queue = [];
		}
		await interaction.reply('順番待ちの読み上げを全て消去し，再生を停止しました');
	}
	if (interaction.commandName === 'voice') {
		const voiceId = interaction.options.getString('character', true);
		const key = makeKey(interaction.guildId!, interaction.user.id);
		userSettings.set(key, { voiceId });
		await interaction.reply(`使用する音声を設定しました（${voices.find((v: { id: string }) => v.id === voiceId)?.name || '不明な音声'}）`);
	}
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
	const connection = getVoiceConnection(oldState.guild.id);
	if (!connection) return;
	const botChannelId = oldState.guild.members.me?.voice.channelId;
	if (!botChannelId) return;
	if (oldState.channelId === botChannelId && newState.channelId !== botChannelId) {
		const channel = oldState.guild.channels.cache.get(botChannelId);

		if (channel && channel.isVoiceBased()) {
			const humanMembers = channel.members.filter(member => !member.user.bot);
			if (humanMembers.size === 0) {
				connection.destroy();
			}
		}
	}
});

function makeKey(guildId: string, userId: string) {
	return `${guildId}-${userId}`;
}

function processQueue(guildId: string) {
	const serverData = guildData.get(guildId);
	if (!serverData) return;
	if (serverData.queue.length === 0) return;
	if (serverData.player.state.status === AudioPlayerStatus.Playing) return;
	const { path: wavPath } = serverData.queue.shift()!;
	try {
		const resource = createAudioResource(wavPath, { inputType: StreamType.Arbitrary });
		serverData.player.once(AudioPlayerStatus.Idle, () => {
			setTimeout(() => {
				if (fs.existsSync(wavPath)) {
					try {
						fs.unlinkSync(wavPath);
					}
					catch (error) {
						console.error('音声ファイルの削除中にエラー発生：', error);
					}
				}
			}, 1000);
		});

		serverData.player.play(resource);
	}
	catch (error) {
		console.error('音声の再生中にエラー発生：', error);
		if (fs.existsSync(wavPath)) {
			try {
				fs.unlinkSync(wavPath);
			}
			catch (error) {
				console.error('音声ファイルの削除中にエラー発生：', error);
			}
		}
		processQueue(guildId);
	}
}