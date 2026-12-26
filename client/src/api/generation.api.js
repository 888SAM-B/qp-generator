import { apiClient } from './client.js';

export const generationApi = {
  async previewBlueprint(payload) {
    const { data } = await apiClient.post('/generation/blueprint', payload);
    return data.data;
  },
  async start(payload) {
    const { data } = await apiClient.post('/generation/start', payload);
    return data.data;
  },
  async getJobStatus(jobId) {
    const { data } = await apiClient.get(`/generation/${jobId}/status`);
    return data.data.job;
  },
  async retryJob(jobId) {
    const { data } = await apiClient.post(`/generation/${jobId}/retry`);
    return data.data.job;
  },
  async listHistory(params = {}) {
    const { data } = await apiClient.get('/generation/history', { params });
    return { jobs: data.data.jobs, meta: data.meta };
  },
  async listPapers(params = {}) {
    const { data } = await apiClient.get('/papers', { params });
    return { papers: data.data.papers, meta: data.meta };
  },
  async getPaper(id) {
    const { data } = await apiClient.get(`/papers/${id}`);
    return data.data;
  },
  async getAnswerKey(id) {
    const { data } = await apiClient.get(`/papers/${id}/answer-key`);
    return data.data;
  },
  async getValidation(id) {
    const { data } = await apiClient.get(`/papers/${id}/validation`);
    return data.data;
  },
  async updateQuestion(paperId, questionId, payload) {
    const { data } = await apiClient.patch(`/papers/${paperId}/questions/${questionId}`, payload);
    return data.data;
  },
  async regenerateQuestion(paperId, questionId) {
    const { data } = await apiClient.post(`/papers/${paperId}/questions/${questionId}/regenerate`);
    return data.data;
  },
  async updateAnswer(paperId, answerId, payload) {
    const { data } = await apiClient.patch(`/papers/${paperId}/answers/${answerId}`, payload);
    return data.data;
  },
  async regenerateAnswer(paperId, answerId) {
    const { data } = await apiClient.post(`/papers/${paperId}/answers/${answerId}/regenerate`);
    return data.data;
  },
  async generateMissingAnswers(paperId) {
    const { data } = await apiClient.post(`/papers/${paperId}/answers/generate-missing`);
    return data.data;
  },
  async approvePaper(paperId, { acknowledgeWarnings = false } = {}) {
    const { data } = await apiClient.post(`/papers/${paperId}/approve`, { acknowledgeWarnings });
    return data.data;
  },
  async deletePaper(paperId) {
    const { data } = await apiClient.delete(`/papers/${paperId}`);
    return data.data;
  },
};
