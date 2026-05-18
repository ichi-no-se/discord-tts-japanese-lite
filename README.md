# discord-tts-japanese-lite

軽量・高速な日本語読み上げ用の Discord Bot．
リソースの限られた環境（Raspberry Pi 上など）でも軽快に動作するように設計．

## 環境構築

この Bot を動かすためには，以下の環境・ツールが必要です．

- Node.js
- FFmpeg
- Open JTalk

### Linux（Raspberry Pi OS）

```bash
sudo apt install npm ffmpeg open-jtalk open-jtalk-mecab-naist-jdic -y
```

## 導入方法

1. リポジトリのクローンと依存関係のインストール

```bash
git clone [https://github.com/ichi-no-se/discord-tts-japanese-lite.git](https://github.com/ichi-no-se/discord-tts-japanese-lite.git)
cd discord-tts-japanese-lite
npm install
```

2. 環境変数の設定（`env`）

プロジェクトのルートディレクトリに `.env` ファイルを作成し，Discord Bot のトークンを設定します．`.env.example` を参考にしてください．

3. 音声モデルの設定（`voices.json`）

プロジェクトのルートディレクトリに `voices.json` ファイルを作成し，辞書のパスと，使用する音声モデルのパスを指定します．`voices.json.example` を参考にしてください．

音声モデルは例えば[こちら](https://sourceforge.net/projects/open-jtalk/files/HTS%20voice/)から入手できます．

## BOT に必要な権限

Bot をサーバーに招待する際，以下の権限が必要です．

**一般権限**
- チャンネルを表示 (View Channels)

**テキストの権限**
- メッセージを送る (Send Messages)

**音声の権限**
- 接続 (Connect)
- 発言 (Speak)

## 使い方

すべてスラッシュコマンドに対応しています．

|コマンド|説明|
|---|---|
|`/join`|コマンドを実行したユーザのボイスチャンネルに Bot を接続します．|
|`/leave`|ボイスチャンネルから Bot を切断します．|
|`/say [text]`|指定したテキストを読み上げます．|
|`/clear`|現在の読み上げを停止し，読み上げの順番待ちも全て消去します．|
|`/voice`|声を変更します．|

## 実行コマンド

開発モード

```bash
npm run dev
```

本番用ビルドと実行

```bash
npm run build
npm start
```

## ライセンス

MIT LICENSE
