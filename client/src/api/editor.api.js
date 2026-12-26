import { apiClient } from './client.js';

export const editorApi = {
  async listQuestionPapers(params = {}) {
    const { data } = await apiClient.get('/question-papers', { params });
    return { papers: data.data.papers, meta: data.meta };
  },
  async getQuestionPaper(id) {
    const { data } = await apiClient.get(`/question-papers/${id}`);
    return data.data;
  },
  async updateQuestionPaper(id, payload) {
    const { data } = await apiClient.patch(`/question-papers/${id}`, payload);
    return data.data;
  },
  async duplicatePaper(id) {
    const { data } = await apiClient.post(`/question-papers/${id}/duplicate`);
    return data.data.paper;
  },
  async deletePaper(id) {
    const { data } = await apiClient.delete(`/question-papers/${id}`);
    return data.data;
  },

  // Questions
  async addQuestion(payload) {
    const { data } = await apiClient.post('/questions', payload);
    return data.data;
  },
  async updateQuestion(questionId, payload) {
    const { data } = await apiClient.patch(`/questions/${questionId}`, payload);
    return data.data;
  },
  async deleteQuestion(questionId) {
    const { data } = await apiClient.delete(`/questions/${questionId}`);
    return data.data;
  },
  async regenerateQuestion(questionId, payload = {}) {
    const { data } = await apiClient.post(`/questions/${questionId}/regenerate`, payload);
    return data.data;
  },
  async bulkRegenerate(payload) {
    const { data } = await apiClient.post('/questions/bulk-regenerate', payload);
    return data.data;
  },

  // Answers
  async updateAnswer(answerId, payload) {
    const { data } = await apiClient.patch(`/answers/${answerId}`, payload);
    return data.data;
  },
  async regenerateAnswer(answerId) {
    const { data } = await apiClient.post(`/answers/${answerId}/regenerate`);
    return data.data;
  },
  async regenerateAllAnswers(paperId, payload = {}) {
    const { data } = await apiClient.post(`/answers/paper/${paperId}/regenerate-all`, payload);
    return data.data;
  },

  // Versions
  async listVersions(paperId) {
    const { data } = await apiClient.get(`/question-papers/${paperId}/versions`);
    return data.data.versions;
  },
  async getVersion(paperId, versionId) {
    const { data } = await apiClient.get(`/question-papers/${paperId}/versions/${versionId}`);
    return data.data.version;
  },
  async compareVersions(paperId, from, to) {
    const { data } = await apiClient.get(`/question-papers/${paperId}/versions/compare`, {
      params: { from, to },
    });
    return data.data.diff;
  },
  async restoreVersion(paperId, versionId, reason = '') {
    const { data } = await apiClient.post(`/question-papers/${paperId}/versions/${versionId}/restore`, {
      reason,
    });
    return data.data;
  },

  // Approvals
  async approvePaper(paperId, payload = {}) {
    const { data } = await apiClient.post(`/question-papers/${paperId}/approve`, payload);
    return data.data;
  },
  async requestReview(paperId, comments = '') {
    const { data } = await apiClient.post(`/question-papers/${paperId}/request-review`, { comments });
    return data.data;
  },
  async listApprovals(paperId) {
    const { data } = await apiClient.get(`/question-papers/${paperId}/approvals`);
    return data.data.approvals;
  },
};
