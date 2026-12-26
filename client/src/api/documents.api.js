import { apiClient } from './client.js';

export const documentsApi = {
  async upload({
    file,
    subjectId,
    documentType,
    title,
    confirmReplaceActive = false,
    setActive = true,
    replaceDocumentId,
    onUploadProgress,
  }) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('subjectId', subjectId);
    formData.append('documentType', documentType);
    if (title) formData.append('title', title);
    formData.append('confirmReplaceActive', String(confirmReplaceActive));
    formData.append('setActive', String(setActive));
    if (replaceDocumentId) formData.append('replaceDocumentId', replaceDocumentId);

    const { data } = await apiClient.post('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
      onUploadProgress,
    });
    return data.data.document;
  },

  async list(params = {}) {
    const { data } = await apiClient.get('/documents', { params });
    return { documents: data.data.documents, meta: data.meta };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/documents/${id}`);
    return data.data.document;
  },

  async getStatus(id) {
    const { data } = await apiClient.get(`/documents/${id}/status`);
    return data.data.status;
  },

  async getTopics(id) {
    const { data } = await apiClient.get(`/documents/${id}/topics`);
    return data.data;
  },

  async getContent(id, params = {}) {
    const { data } = await apiClient.get(`/documents/${id}/content`, { params });
    return { document: data.data.document, chunks: data.data.chunks, meta: data.meta };
  },

  async createPastedSyllabus(payload) {
    const { data } = await apiClient.post('/documents/syllabus/paste', payload);
    return data.data.document;
  },

  async createManualSyllabus(payload) {
    const { data } = await apiClient.post('/documents/syllabus/manual', payload);
    return data.data.document;
  },

  async saveSyllabusEdits(id, payload) {
    const { data } = await apiClient.patch(`/documents/${id}/syllabus`, payload);
    return data.data;
  },

  async approveSyllabus(id, payload = {}) {
    const { data } = await apiClient.post(`/documents/${id}/syllabus/approve`, payload);
    return data.data;
  },

  async reprocess(id, payload = {}) {
    const { data } = await apiClient.post(`/documents/${id}/reprocess`, payload);
    return data.data.document;
  },

  async update(id, payload) {
    const { data } = await apiClient.patch(`/documents/${id}`, payload);
    return data.data.document;
  },

  async remove(id) {
    const { data } = await apiClient.delete(`/documents/${id}`);
    return data.data;
  },
};
