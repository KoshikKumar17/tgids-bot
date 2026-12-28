// Telegram ID bot for Cloudflare Workers
// Secrets required: BOT_TOKEN, WEBHOOK_SECRET (letters, digits, _ or -)
const DEPLOY_URL = "https://github.com/KoshikKumar17/tgids-bot";

let me; // cached getMe result

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/setup") {
      if (url.searchParams.get("key") !== env.WEBHOOK_SECRET) return new Response("Forbidden", { status: 403 });
      const hook = await api(env, "setWebhook", {
        url: url.origin + "/webhook",
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ["message", "channel_post", "inline_query", "my_chat_member", "callback_query"],
      });
      const cmds = await api(env, "setMyCommands", {
        commands: [
          { command: "start", description: "Start the bot" },
          { command: "id", description: "Get IDs (reply to a message for theirs)" },
          { command: "info", description: "Every detail about a message, user or chat" },
          { command: "json", description: "Raw message data" },
          { command: "pick", description: "Choose a user, group or channel (private)" },
          { command: "help", description: "How to use" },
        ],
      });
      return Response.json({ hook, cmds });
    }
    if (req.method !== "POST" || url.pathname !== "/webhook") return new Response("ID bot is running");
    if (req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET)
      return new Response("Forbidden", { status: 403 });
    try {
      await handle(await req.json(), env);
    } catch (e) {
      console.error(e); // still return 200 so Telegram doesn't retry forever
    }
    return new Response("ok");
  },
};

async function api(env, method, body = {}) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!data.ok) console.error(method, data.description);
  return data;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const code = (v) => `<code>${esc(v)}</code>`; // tap to copy
const name = (x) => esc(x.title || [x.first_name, x.last_name].filter(Boolean).join(" ") || "Unknown");
const userLine = (label, u) => `${u.is_bot ? "🤖" : "👤"} <b>${label}:</b> ${code(u.id)} — ${name(u)}${u.username ? " @" + u.username : ""}`;
const chatLine = (label, c) => `💬 <b>${label}:</b> ${code(c.id)} — ${name(c)} (${c.type || "chat"})${c.username ? " @" + c.username : ""}`;
const senderLine = (label, m) =>
  m.sender_chat ? chatLine(label + " (sent as chat)", m.sender_chat) : m.from ? userLine(label, m.from) : "";

function forwardLine(o) {
  if (!o) return "";
  if (o.type === "user") return userLine("Forwarded from", o.sender_user);
  if (o.type === "hidden_user") return `🙈 <b>Forwarded from:</b> ${esc(o.sender_user_name)} (ID hidden by their privacy settings)`;
  if (o.type === "chat") return chatLine("Forwarded from", o.sender_chat);
  if (o.type === "channel")
    return chatLine("Forwarded from", o.chat) + `\n🔢 <b>Original message ID:</b> ${code(o.message_id)}`;
  return "";
}

// IDs found inside a message: media, contacts, mentions, emoji, etc.
function extras(m) {
  const out = [];
  const kinds = ["sticker", "animation", "video", "video_note", "voice", "audio", "document"];
  const kind = kinds.find((k) => m[k]);
  const file = m.photo ? m.photo.at(-1) : kind && m[kind];
  if (file) {
    out.push(`📎 <b>${m.photo ? "photo" : kind} file_id:</b> ${code(file.file_id)}`);
    out.push(`<b>file_unique_id:</b> ${code(file.file_unique_id)}`);
    if (file.set_name) out.push(`<b>Sticker set:</b> ${code(file.set_name)}`);
    if (file.custom_emoji_id) out.push(`<b>Custom emoji ID:</b> ${code(file.custom_emoji_id)}`);
  }
  if (m.media_group_id) out.push(`🖼 <b>Album ID:</b> ${code(m.media_group_id)}`);
  if (m.contact)
    out.push(m.contact.user_id ? `📇 <b>Contact user ID:</b> ${code(m.contact.user_id)}` : "📇 This contact has no Telegram ID attached");
  if (m.poll) out.push(`📊 <b>Poll ID:</b> ${code(m.poll.id)}`);
  if (m.via_bot) out.push(userLine("Via bot", m.via_bot));
  for (const e of [...(m.entities || []), ...(m.caption_entities || [])]) {
    if (e.type === "text_mention") out.push(userLine("Mentioned", e.user));
    if (e.type === "custom_emoji") out.push(`✨ <b>Custom emoji ID:</b> ${code(e.custom_emoji_id)}`);
  }
  return out.slice(0, 20);
}

function report(m) {
  const out = [];
  if (m.chat.type === "private") out.push(userLine("Your ID", m.from));
  else {
    out.push(chatLine("Chat", m.chat));
    out.push(senderLine("You", m));
    if (m.is_topic_message) out.push(`🧵 <b>Topic ID:</b> ${code(m.message_thread_id)}`);
  }
  out.push(`🔢 <b>Message ID:</b> ${code(m.message_id)}`);

  const r = m.reply_to_message;
  if (r && !r.forum_topic_created) {
    out.push("", "<b>---- Replied message ----</b>", ...[senderLine("Sender", r), forwardLine(r.forward_origin)].filter(Boolean),
      `🔢 <b>Message ID:</b> ${code(r.message_id)}`, ...extras(r));
  }
  const x = m.external_reply; // reply to a message in another chat
  if (x) out.push("", "<b>---- External reply ----</b>", forwardLine(x.origin), x.chat ? chatLine("Chat", x.chat) : "");

  if (m.forward_origin) out.push("", forwardLine(m.forward_origin));
  out.push(...extras(m));
  return out.filter(Boolean).join("\n\n");
}

const field = (label, v) => (v || v === 0 ? `<b>${label}:</b> ${code(v)}` : "");
const when = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const size = (n) => n && (n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB");

// Only the useful details about a user, group or channel
async function lookup(env, id, here, known) {
  const res = await api(env, "getChat", { chat_id: id });
  if (!res.ok) {
    if (!known) return [`No extra details for ${code(id)}`];
    // Telegram often refuses getChat for bots, so show what the message told us
    return [`<b>---- ${name(known)} ----</b>`, field("ID", known.id), field("Type", known.is_bot ? "bot" : "user"),
      known.username ? `<b>Username:</b> @${known.username}` : ""];
  }
  const c = res.result;
  const person = c.type === "private";
  const bd = c.birthdate;
  const out = [
    `<b>---- ${name(c)} ----</b>`,
    field("ID", c.id),
    field("Type", person ? (known?.is_bot ?? /bot$/i.test(c.username || "") ? "bot" : "user") : c.type),
    c.username ? `<b>Username:</b> @${c.username}` : "",
    field(person ? "Bio" : "Description", (c.bio || c.description || "").slice(0, 300)),
    field("Birthday", bd && [bd.day, bd.month, bd.year].filter(Boolean).join("/")),
    field("Personal channel ID", c.personal_chat?.id),
    field("Linked chat ID", c.linked_chat_id),
  ];
  if (person) {
    const p = await api(env, "getUserProfilePhotos", { user_id: c.id, limit: 1 });
    if (p.ok) out.push(field("Profile photos", p.result.total_count));
    if (here && here.type !== "private") {
      const mem = await api(env, "getChatMember", { chat_id: here.id, user_id: c.id });
      if (mem.ok) out.push(field("Status here", mem.result.status));
    }
  } else {
    const n = await api(env, "getChatMemberCount", { chat_id: c.id });
    if (n.ok) out.push(field("Members", n.result));
    const a = await api(env, "getChatAdministrators", { chat_id: c.id });
    if (a.ok) out.push("<b>Admins:</b>", ...a.result.slice(0, 15).map((x) =>
      `${code(x.user.id)} — ${name(x.user)}${x.status === "creator" ? " (owner)" : ""}`));
  }
  return out;
}

async function info(env, m, arg) {
  if (arg) return lookup(env, /^-?\d+$/.test(arg) ? Number(arg) : arg, m.chat);
  const r = m.reply_to_message && !m.reply_to_message.forum_topic_created ? m.reply_to_message : null;
  const t = r || m;
  const out = ["<b>---- Message ----</b>", field("Message ID", t.message_id), field("Sent", when(t.date))];

  const o = t.forward_origin;
  if (o) out.push(forwardLine(o), field("Originally sent", when(o.date)));

  const kinds = ["sticker", "animation", "video", "video_note", "voice", "audio", "document"];
  const kind = t.photo ? "photo" : kinds.find((k) => t[k]);
  const f = kind === "photo" ? t.photo.at(-1) : t[kind];
  if (f) {
    out.push("<b>---- File ----</b>", field("Type", kind), field("Name", f.file_name), field("Format", f.mime_type),
      field("Size", size(f.file_size)), field("Dimensions", f.width && `${f.width}×${f.height}`),
      field("Duration", f.duration && `${f.duration} sec`), field("Sticker set", f.set_name),
      field("File ID", f.file_id), field("Unique ID", f.file_unique_id));
  }
  if (t.contact) out.push(field("Contact ID", t.contact.user_id), field("Phone", t.contact.phone_number));

  const users = [t.from, o?.sender_user, m.from].filter(Boolean);
  const ids = new Set([
    t.sender_chat?.id || t.from?.id,
    o?.sender_user?.id || o?.sender_chat?.id || o?.chat?.id,
    r ? undefined : m.chat.id,
  ].filter(Boolean));
  for (const id of ids) out.push(...(await lookup(env, id, m.chat, users.find((u) => u.id === id))));
  return out.filter(Boolean);
}

// Close button data holds who asked and which messages to delete
const closeButton = (m, ids = []) => [{ text: "❌ Close", callback_data: ["x", m.from?.id || 0, ...ids].join(":") }];

async function close(env, q) {
  const msg = q.message;
  const answer = (text) => api(env, "answerCallbackQuery", { callback_query_id: q.id, text });
  if (!msg) return answer("Too old to delete");
  const [, owner, ...ids] = q.data.split(":");
  if (msg.chat.type !== "private" && String(q.from.id) !== owner) {
    const mem = await api(env, "getChatMember", { chat_id: msg.chat.id, user_id: q.from.id });
    if (!["creator", "administrator"].includes(mem.result?.status))
      return answer("Only the requester or an admin can close this");
  }
  const res = await api(env, "deleteMessages", {
    chat_id: msg.chat.id,
    message_ids: [...ids.map(Number), msg.message_id].sort((a, b) => a - b),
  });
  return answer(res.ok ? "" : "Could not delete this message");
}

const HELP = `<b>Telegram IDs Bot</b>

• /id — your ID and the chat ID

• Reply to a message with /id — their ID

• Forward me a message — original sender or channel ID

• Send a sticker, file or contact — its IDs

• /pick — choose any user, bot, group or channel

• /id @channelname — public group or channel ID

• /info — every detail (reply to a message, or add @name or an ID)

• /json — raw message data (reply to a message)

Made by @KoshikZ`;

const START_MSG = `Hi!

This bot helps you find IDs of any Telegram channel, user, group, file, etc. Click /help for more details.

Made by @KoshikZ`;

// request_id remembers which /pick command opened the keyboard
const pickKeyboard = (id) => ({
  resize_keyboard: true,
  one_time_keyboard: true,
  keyboard: [
    [
      { text: "👤 User", request_users: { request_id: id * 10 + 1, user_is_bot: false } },
      { text: "🤖 Bot", request_users: { request_id: id * 10 + 2, user_is_bot: true } },
    ],
    [
      { text: "👥 Group", request_chat: { request_id: id * 10 + 3, chat_is_channel: false } },
      { text: "📢 Channel", request_chat: { request_id: id * 10 + 4, chat_is_channel: true } },
    ],
    [{ text: "❌ Cancel" }],
  ],
});

// Telegram only removes a keyboard through a message, so send one and delete it
async function removeKeyboard(env, chatId, alsoDelete) {
  const res = await api(env, "sendMessage", { chat_id: chatId, text: "…", reply_markup: { remove_keyboard: true } });
  const ids = [...alsoDelete, res.result?.message_id].filter(Boolean);
  await api(env, "deleteMessages", { chat_id: chatId, message_ids: ids.sort((x, y) => x - y) });
}

async function handle(update, env) {
  if (update.callback_query?.data?.startsWith("x:")) return close(env, update.callback_query);

  const q = update.inline_query;
  if (q) {
    return api(env, "answerInlineQuery", {
      inline_query_id: q.id, cache_time: 0, is_personal: true,
      results: [{
        type: "article", id: "me", title: "Send my ID", description: String(q.from.id),
        input_message_content: { message_text: userLine("ID", q.from), parse_mode: "HTML" },
      }],
    });
  }

  const added = update.my_chat_member;
  if (added) {
    const was = added.old_chat_member.status, now = added.new_chat_member.status;
    if (["left", "kicked"].includes(was) && ["member", "administrator"].includes(now) && added.chat.type !== "private")
      return api(env, "sendMessage", { chat_id: added.chat.id, text: chatLine("Chat", added.chat), parse_mode: "HTML" });
    return;
  }

  const m = update.message || update.channel_post;
  if (!m) return;
  const send = (text, extra = {}) =>
    api(env, "sendMessage", {
      chat_id: m.chat.id, text, parse_mode: "HTML",
      message_thread_id: m.is_topic_message ? m.message_thread_id : undefined,
      reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true },
      reply_markup: { inline_keyboard: [closeButton(m)] },
      ...extra,
    });

  const shared = m.users_shared || m.chat_shared;
  if (shared) {
    // Delete the /pick command, the "Choose" message and the selection notice
    const cmdId = Math.floor(shared.request_id / 10);
    await removeKeyboard(env, m.chat.id, cmdId ? [cmdId, cmdId + 1, m.message_id] : [m.message_id]);
    const text = m.users_shared
      ? m.users_shared.users.map((u) => `👤 <b>Picked ID:</b> ${code(u.user_id)}`).join("\n\n")
      : `💬 <b>Picked chat ID:</b> ${code(m.chat_shared.chat_id)}`;
    return send(text, { reply_parameters: undefined });
  }
  if (m.text === "❌ Cancel" && m.chat.type === "private")
    return removeKeyboard(env, m.chat.id, [m.message_id - 1, m.message_id]);

  const [, cmd, target, arg] = (m.text || "").match(/^\/(\w+)(?:@(\w+))?(?:\s+(\S+))?/) || [];
  if (target) {
    me ||= (await api(env, "getMe")).result;
    if (target.toLowerCase() !== me?.username.toLowerCase()) return; // meant for another bot
  }
  const isPrivate = m.chat.type === "private";

  if (cmd === "start" || cmd === "help") {
    const body = cmd === "start" ? START_MSG : HELP;
    const rows = [closeButton(m)];
    if (cmd === "start") rows.unshift([{ text: "🚀 Deploy your own bot", url: env.DEPLOY_URL || DEPLOY_URL }]);
    return send(isPrivate ? `${body}\n\n${userLine("Your ID", m.from)}` : body, {
      reply_markup: { inline_keyboard: rows },
    });
  }

  if (cmd === "pick") {
    return isPrivate
      ? send("Choose what to look up:", { reply_markup: pickKeyboard(m.message_id) })
      : send("Use /pick in a private chat with me.");
  }
  if ((cmd === "id" || cmd === "me") && arg?.startsWith("@")) {
    const res = await api(env, "getChat", { chat_id: arg });
    return send(res.ok ? chatLine("Found", res.result)
      : "Not found. Bots can only look up public groups and channels by username, not users. Try /pick.");
  }
  if (cmd === "id" || cmd === "me") return send(report(m));
  if (cmd === "info") {
    // Long results are split; one Close button removes every part
    const parts = [""];
    for (const line of await info(env, m, arg)) {
      if (parts.at(-1).length + line.length > 3800) parts.push("");
      parts[parts.length - 1] += line + "\n\n";
    }
    const sent = [];
    for (const [i, part] of parts.slice(0, 5).entries()) {
      const last = i === Math.min(parts.length, 5) - 1;
      const res = await send(part, { reply_markup: last ? { inline_keyboard: [closeButton(m, sent)] } : undefined });
      if (res.ok) sent.push(res.result.message_id);
    }
    return;
  }
  if (cmd === "json") {
    const json = JSON.stringify(m.reply_to_message || m, null, 2);
    if (json.length < 3500) return send(`<pre>${esc(json)}</pre>`);
    const form = new FormData();
    form.append("chat_id", String(m.chat.id));
    form.append("reply_markup", JSON.stringify({ inline_keyboard: [closeButton(m)] }));
    if (m.is_topic_message) form.append("message_thread_id", String(m.message_thread_id));
    form.append("document", new Blob([json], { type: "application/json" }), "message.json");
    return fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendDocument`, { method: "POST", body: form });
  }

  // In groups stay quiet unless commanded
  if (isPrivate && !cmd) return send(report(m));
}
