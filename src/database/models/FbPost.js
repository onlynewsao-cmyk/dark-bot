const mongoose = require('mongoose');

// Posts do Facebook (PÁGINAS) agendados pelo dashboard.
// Grupos NÃO entram aqui: a Meta removeu a Groups API em22/Abril/2024
// (publish_to_groups — nenhuma app pode publicar em grupos via API).
const FbPostSchema = new mongoose.Schema({
  message: { type: String, required: true },
  mediaUrl: { type: String, default: '' },
  mediaType: { type: String, enum: ['none', 'photo', 'video'], default: 'none' },
  pageId: { type: String, required: true },
  pageName: { type: String, default: '' },
  scheduledFor: { type: Date, required: true },
  sent: { type: Boolean, default: false },
  sentAt: { type: Date, default: null },
  attempts: { type: Number, default: 0 },
  error: { type: String, default: '' },
  fbPostId: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('FbPost', FbPostSchema);
