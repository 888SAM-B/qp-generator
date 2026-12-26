import { apiClient } from './client.js';

export const exportsApi = {
  async exportQuestionPaperPdf(paperId, payload = {}) {
    const { data } = await apiClient.post(`/exports/question-paper/${paperId}/pdf`, payload);
    return data.data.export;
  },
  async exportQuestionPaperDocx(paperId, payload = {}) {
    const { data } = await apiClient.post(`/exports/question-paper/${paperId}/docx`, payload);
    return data.data.export;
  },
  async exportAnswerKeyPdf(paperId, payload = {}) {
    const { data } = await apiClient.post(`/exports/answer-key/${paperId}/pdf`, payload);
    return data.data.export;
  },
  async exportAnswerKeyDocx(paperId, payload = {}) {
    const { data } = await apiClient.post(`/exports/answer-key/${paperId}/docx`, payload);
    return data.data.export;
  },
  async getHistory(paperId) {
    const { data } = await apiClient.get(`/exports/history/${paperId}`);
    return data.data.exports;
  },
  async getStatus(exportId) {
    const { data } = await apiClient.get(`/exports/${exportId}/status`);
    return data.data.export;
  },
  async getDownloadLink(exportId) {
    const { data } = await apiClient.get(`/exports/${exportId}/download`);
    return data.data;
  },
};
