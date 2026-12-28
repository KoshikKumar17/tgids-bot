# Telegram ID Bot

A simple Telegram bot that shows user, chat, topic, message and file IDs. Runs on Cloudflare Workers with no dependencies or database.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/KoshikKumar17/tgids-bot)

## Features
- `/id`: your ID, chat ID and topic ID
- Reply with `/id`: the other user's or channel's ID
- Forwarded messages (private chat): original sender ID, unless hidden
- Stickers, media, contacts, mentions and custom emoji IDs
- `/info`: all message, media, user, group and channel details (reply, or add `@name` or an ID)
- `/json`: raw message data
- `/pick`: choose a user, bot, group or channel to get its ID
- `/id @name`: public groups and channels
- Inline mode: `@yourbot` sends your ID

Bots cannot see phone numbers (unless a contact is shared), last seen or account creation dates. Some details need the bot to be a member or admin of the chat. `/info` and `/json` reply in the current chat, so use them privately for sensitive content.

## Before you start
1. Create a bot with [@BotFather](https://t.me/BotFather) and copy the token.
2. Make up a long `WEBHOOK_SECRET` using only letters, numbers, `_` or `-`.

## Option 1: Copy and paste
1. In the Cloudflare dashboard, open **Workers & Pages** and create a "Hello World" Worker.
2. Click **Edit code**, replace everything with `worker.js`, then **Deploy**.
3. In **Settings → Variables and Secrets**, add the secrets `BOT_TOKEN` and `WEBHOOK_SECRET`.

## Option 2: Deploy the repository
Use the button above, or run:

```bash
git clone https://github.com/KoshikKumar17/tgids-bot
cd tgids-bot
npx wrangler deploy
npx wrangler secret put BOT_TOKEN
npx wrangler secret put WEBHOOK_SECRET
```

## Final step (both options)
Open this URL once:

```
https://YOUR-WORKER.workers.dev/setup?key=YOUR_WEBHOOK_SECRET
```

Both `hook` and `cmds` should show `"ok": true`.

## Optional
- For inline mode, send `/setinline` to @BotFather.

## License 
> [The Unlicense](./LICENSE)
>
> Anyone can use this code without any restrictions.
> 
> Made by [Koshik](https://koshik.pages.dev)
