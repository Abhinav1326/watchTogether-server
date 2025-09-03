  // ...existing code...
import { Server } from "socket.io";
import http from "http";
import express from "express";
import cors from "cors";

const app = express();
const server = http.createServer(app);

// Allow REST/API CORS (if you add routes now or later)
app.use(
  cors({
    origin: "https://watch-together-hc8i.vercel.app",
    methods: ["GET", "POST"],
    credentials: true,
  })
);

// Lightweight health endpoint (useful on Render)
app.get("/", (_req, res) => res.send("OK"));

const io = new Server(server, {
  cors: {
    origin: "https://watch-together-hc8i.vercel.app",
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// Track usernames and chat history per room
const roomUsers = {};
const roomChats = {};

io.on("connection", (socket) => {
  // Relay request-offer event for screen sharing
  socket.on("request-offer", ({ roomId, to }) => {
    io.to(to).emit("request-offer", { requesterId: socket.id, roomId });
  });
  // Screen sharing state events
  socket.on("screen-sharing-active", ({ roomId }) => {
    socket.to(roomId).emit("screen-sharing-active", { sharerId: socket.id });
  });
  socket.on("screen-sharing-stopped", ({ roomId }) => {
    socket.to(roomId).emit("screen-sharing-stopped", { sharerId: socket.id });
  });
  console.log("User connected:", socket.id);

  socket.on("join_room", ({ roomId, username }) => {
    socket.join(roomId);
    socket.roomId = roomId;
    socket.username = username;

    if (!roomUsers[roomId]) roomUsers[roomId] = {};
    roomUsers[roomId][socket.id] = username;

    // Emit updated user list to room
    io.to(roomId).emit("room_users", Object.values(roomUsers[roomId]));

    // Send chat history to the user who joined
    if (!roomChats[roomId]) roomChats[roomId] = [];
    socket.emit("room_chat_history", roomChats[roomId]);

    // --- WebRTC signaling for screen sharing ---
    // Notify others in the room that a new user joined (for peer connection)
    socket.to(roomId).emit("user_joined", socket.id);

    console.log(`User ${socket.id} (${username}) joined room ${roomId}`);
  });
  // WebRTC signaling events for screen sharing
  // Relay offer, answer, and ice-candidate to specific peer
  socket.on("offer", ({ roomId, offer, to }) => {
    io.to(to).emit("offer", { sender: socket.id, offer });
  });
  socket.on("answer", ({ roomId, answer, to }) => {
    io.to(to).emit("answer", { sender: socket.id, answer });
  });
  socket.on("ice-candidate", ({ roomId, candidate, to }) => {
    io.to(to).emit("ice-candidate", { sender: socket.id, candidate });
  });


  // Chat message handling
  socket.on("chat_message", (msg) => {
    const roomId = socket.roomId;
    if (!roomId) return;
    if (!roomChats[roomId]) roomChats[roomId] = [];
    roomChats[roomId].push(msg);
    io.to(roomId).emit("chat_message", msg);
  });

  // --- Video sync events ---
  // Play event
  socket.on("video_play", ({ roomId, currentTime }) => {
    socket.to(roomId).emit("video_play", { currentTime });
  });
  // Pause event
  socket.on("video_pause", ({ roomId, currentTime }) => {
    socket.to(roomId).emit("video_pause", { currentTime });
  });
  // Seek event
  socket.on("video_seek", ({ roomId, currentTime }) => {
    socket.to(roomId).emit("video_seek", { currentTime });
  });
  // URL change event
  socket.on("video_url_change", ({ roomId, url }) => {
    socket.to(roomId).emit("video_url_change", { url });
  });

  // ...existing code...

  socket.on("disconnect", () => {
    const roomId = socket.roomId;
    if (roomId && roomUsers[roomId]) {
      delete roomUsers[roomId][socket.id];
      io.to(roomId).emit("room_users", Object.values(roomUsers[roomId]));
      // If no users left in room, delete chat history
      if (Object.keys(roomUsers[roomId]).length === 0) {
        delete roomUsers[roomId];
        delete roomChats[roomId];
      }
    }
    console.log("User disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Socket.io server running on port ${PORT}`);
});
