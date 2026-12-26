import { apiClient } from './client.js';

export const templatesApi = {
  async list() {
    const { data } = await apiClient.get('/document-templates');
    return data.data;
  },
  async create(payload) {
    const { data } = await apiClient.post('/document-templates', payload);
    return data.data.template;
  },
  async update(id, payload) {
    const { data } = await apiClient.patch(`/document-templates/${id}`, payload);
    return data.data.template;
  },
  async remove(id) {
    const { data } = await apiClient.delete(`/document-templates/${id}`);
    return data.data;
  },
};
