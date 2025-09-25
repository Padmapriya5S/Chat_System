// backend/server.js
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();
app.use(cors({ origin: "http://localhost:5173" }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "http://localhost:5173", methods: ["GET", "POST"] },
});

// In-memory demo state
const channels = ["general", "random", "projects"];
const messagesPerChannel = { general: [], random: [], projects: [] };
// channel -> { socketId: username }
const channelUsers = {};

function emitChannelUsers(channel) {
  const users = Object.values(channelUsers[channel] || {});
  io.to(channel).emit("channelUsers", users);
}

io.on("connection", (socket) => {
  console.log("✅ User connected:", socket.id);

  socket.on("getChannels", () => {
    socket.emit("channelList", channels);
  });

  // payload can be "channel" or { channel, user }
  socket.on("joinChannel", (payload) => {
    const channel = typeof payload === "string" ? payload : payload?.channel;
    const user = typeof payload === "string" ? (socket.data.username || "Guest") : (payload?.user || "Guest");
    if (!channel) return;

    // create new channel if needed
    if (!channels.includes(channel)) {
      channels.push(channel);
      messagesPerChannel[channel] = [];
      io.emit("channelList", channels);
    }

    // leave previous channel
    const prev = socket.data.currentChannel;
    if (prev && prev !== channel) {
      socket.leave(prev);
      if (channelUsers[prev]) {
        delete channelUsers[prev][socket.id];
        emitChannelUsers(prev);
      }
    }

    // join new channel
    socket.join(channel);
    socket.data.currentChannel = channel;
    socket.data.username = user;

    channelUsers[channel] = channelUsers[channel] || {};
    channelUsers[channel][socket.id] = user;

    // send history to the joiner
    socket.emit("channelMessages", messagesPerChannel[channel] || []);
    // update presence for that room
    emitChannelUsers(channel);

    console.log(`${socket.id} (${user}) joined #${channel}`);
  });

  // { id, text, by, at, channel }
  socket.on("chat message", (msg) => {
    if (!msg?.channel) return;
    const c = msg.channel;
    messagesPerChannel[c] = messagesPerChannel[c] || [];
    messagesPerChannel[c].push(msg);
    io.to(c).emit("chat message", msg);
  });

  socket.on("leaveChannel", (channel) => {
    if (!channel) return;
    socket.leave(channel);
    if (channelUsers[channel]) {
      delete channelUsers[channel][socket.id];
      emitChannelUsers(channel);
    }
    if (socket.data.currentChannel === channel) socket.data.currentChannel = null;
  });

  socket.on("disconnect", () => {
    const ch = socket.data.currentChannel;
    if (ch && channelUsers[ch]) {
      delete channelUsers[ch][socket.id];
      emitChannelUsers(ch);
    }
    console.log("❌ Disconnected:", socket.id);
  });
});

app.get("/", (_req, res) => res.send("Socket server running"));
server.listen(8000, () => console.log("🚀 Backend running on http://localhost:8000"));
