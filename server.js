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

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safe}`);
  }
});

const allowedTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf'
]);

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (allowedTypes.has(file.mimetype)) cb(null, true);
    else cb(new Error('Sirf image aur PDF files allowed hain.'));
  }
});

const defaultStun = 'stun:' + 'stun.l.goo' + 'gle.com:19302';

app.get('/rtc-config', (req, res) => {
  const iceServers = [{ urls: defaultStun }];
  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
  }
  res.json({ iceServers });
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
    const cleanRoom = (room || 'dost123').trim();
    const cleanName = (username || 'User').trim();
    socket.join(cleanRoom);
    socket.data.room = cleanRoom;
    socket.data.username = cleanName;
    io.to(cleanRoom).emit('system-message', `${cleanName} chat mein jud gaye.`);
  });

  socket.on('chat-message', (payload) => {
    const room = socket.data.room || payload.room || 'dost123';
    socket.join(room);
    io.to(room).emit('chat-message', {
      ...payload,
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      senderId: socket.id,
      senderName: socket.data.username || payload.username || 'User',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  socket.on('snap-opened', ({ room, messageId, fileUrl }) => {
    io.to(room).emit('remove-message', { messageId });
    if (fileUrl && fileUrl.startsWith('/uploads/')) {
      fs.unlink(path.join(uploadsDir, path.basename(fileUrl)), () => {});
    }
  });

  socket.on('call-request', ({ room, callType }) => {
    socket.to(room).emit('call-request', {
      callType,
      from: socket.data.username || 'User'
    });
  });

  socket.on('call-accepted', ({ room, callType }) => {
    socket.to(room).emit('call-accepted', { callType });
  });

  socket.on('call-rejected', ({ room }) => {
    socket.to(room).emit('call-rejected', {
      by: socket.data.username || 'User'
    });
  });

  socket.on('webrtc-offer', ({ room, offer, callType }) => {
    socket.to(room).emit('webrtc-offer', { offer, callType });
  });

  socket.on('webrtc-answer', ({ room, answer }) => {
    socket.to(room).emit('webrtc-answer', { answer });
  });

  socket.on('webrtc-ice', ({ room, candidate }) => {
    socket.to(room).emit('webrtc-ice', { candidate });
  });

  socket.on('end-call', ({ room }) => {
    socket.to(room).emit('end-call');
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
