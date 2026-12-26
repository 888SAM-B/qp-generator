import { apiClient } from './client.js';

export const patternsApi = {
  async list(params = {}) {
    const { data } = await apiClient.get('/patterns', { params });
    return { patterns: data.data.patterns, meta: data.meta };
  },
  async listTemplates(params = {}) {
    const { data } = await apiClient.get('/patterns/templates', { params });
    return { templates: data.data.templates, meta: data.meta };
  },
  async getById(id) {
    const { data } = await apiClient.get(`/patterns/${id}`);
    return data.data.pattern;
  },
  async validate(payload) {
    const { data } = await apiClient.post('/patterns/validate', payload);
    return data.data;
  },
  async create(payload) {
    const { data } = await apiClient.post('/patterns', payload);
    return data.data.pattern;
  },
  async update(id, payload) {
    const { data } = await apiClient.patch(`/patterns/${id}`, payload);
    return data.data.pattern;
  },
  async remove(id) {
    const { data } = await apiClient.delete(`/patterns/${id}`);
    return data.data;
  },
  async duplicate(id, payload = {}) {
    const { data } = await apiClient.post(`/patterns/${id}/duplicate`, payload);
    return data.data.pattern;
  },
  async saveAsTemplate(id, payload = {}) {
    const { data } = await apiClient.post(`/patterns/${id}/save-template`, payload);
    return data.data.template;
  },
  async activate(id) {
    const { data } = await apiClient.post(`/patterns/${id}/activate`);
    return data.data.pattern;
  },
};
