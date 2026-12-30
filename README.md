# ordista

支払い請求を管理するDiscord botです。

このbotは次の3つをDiscordの中で完結させることを目的としています。

- 支払いの請求
- 誰が支払ったかの把握
- 支払い忘れの防止

## for Developers

### Prerequisites

- [mise](https://mise.jdx.dev/)が使用可能

### How to setup

1. ツールのインストール

   ```bash
   mise install
   ```

2. 依存パッケージのインストール

   ```bash
   bun install --frozen-lockfile
   ```

3. `.dev.vars`の作成

    ```bash
    cp .dev.vars.example .dev.vars
    ```

   `.dev.vars`への次の値の設定する。

   | 変数 | 内容 |
   | --- | --- |
   | `DISCORD_APPLICATION_ID` | DiscordアプリケーションのID |
   | `DISCORD_PUBLIC_KEY` | Discordアプリケーションの公開鍵 |
   | `DISCORD_TOKEN` | Discordのbotのトークン |

## License

[MIT License](./LICENSE)
