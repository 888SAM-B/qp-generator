import { apiClient } from './client.js';

export const subjectsApi = {
  async list(params = {}) {
    const { data } = await apiClient.get('/subjects', { params });
    return { subjects: data.data.subjects, meta: data.meta };
  },
  async getById(id) {
    const { data } = await apiClient.get(`/subjects/${id}`);
    return data.data.subject;
  },
  async create(payload) {
    const { data } = await apiClient.post('/subjects', payload);
    return data.data.subject;
  },
  async update(id, payload) {
    const { data } = await apiClient.patch(`/subjects/${id}`, payload);
    return data.data.subject;
  },
  async remove(id) {
    const { data } = await apiClient.delete(`/subjects/${id}`);
    return data.data.subject;
  },
};
