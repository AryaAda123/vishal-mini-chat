const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadsDir));

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${safe}`);
    }
  }),
  limits: { fileSize: 15 * 1024 * 1024 }
});

app.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File nahi mili' });
  res.json({
    url: `/uploads/${req.file.filename}`,
    name: req.file.originalname,
    mimeType: req.file.mimetype
  });
});

io.on('connection', (socket) => {
  socket.on('join-room', ({ room, username }) => {
    const r = String(room || 'dost123').trim();
    const u = String(username || 'User').trim();
    const alreadyJoined = socket.data.room === r && socket.data.username === u;
    socket.join(r);
    socket.data.room = r;
    socket.data.username = u;
    if (!alreadyJoined) {
      io.to(r).emit('user-online', { username: u, socketId: socket.id });
    }
  });

  socket.on('chat-message', (data) => {
    const r = String(data.room || 'dost123').trim();
    socket.join(r);
    io.to(r).emit('chat-message', {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      senderId: socket.id,
      senderName: data.username || 'User',
      type: data.type || 'text',
      text: data.text || '',
      fileUrl: data.fileUrl || '',
      fileName: data.fileName || '',
      replyTo: data.replyTo || null,
      viewOnce: Boolean(data.viewOnce),
      disappear: Boolean(data.disappear),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  socket.on('snap-opened', ({ room, messageId, fileUrl }) => {
    io.to(String(room || 'dost123').trim()).emit('remove-message', { messageId });
    if (fileUrl && fileUrl.startsWith('/uploads/')) {
      fs.unlink(path.join(uploadsDir, path.basename(fileUrl)), () => {});
    }
  });

  socket.on('call-request', ({ room, callType, from }) => {
    const r = String(room || 'dost123').trim();
    socket.join(r);
    socket.to(r).emit('call-request', { callType, from: from || 'User' });
  });

  socket.on('call-accepted', ({ room, callType }) => {
    socket.to(String(room || 'dost123').trim()).emit('call-accepted', { callType });
  });

  socket.on('call-rejected', ({ room, by }) => {
    socket.to(String(room || 'dost123').trim()).emit('call-rejected', { by: by || 'User' });
  });

  socket.on('webrtc-offer', ({ room, offer, callType }) => {
    socket.to(String(room || 'dost123').trim()).emit('webrtc-offer', { offer, callType });
  });

  socket.on('webrtc-answer', ({ room, answer }) => {
    socket.to(String(room || 'dost123').trim()).emit('webrtc-answer', { answer });
  });

  socket.on('webrtc-ice', ({ room, candidate }) => {
    socket.to(String(room || 'dost123').trim()).emit('webrtc-ice', { candidate });
  });

  socket.on('end-call', ({ room }) => {
    socket.to(String(room || 'dost123').trim()).emit('end-call');
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server started on ${PORT}`));
