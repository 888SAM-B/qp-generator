import { apiClient } from './client.js';

export const authApi = {
  async register(payload) {
    const { data } = await apiClient.post('/auth/register', payload);
    return data.data;
  },
  async login(payload) {
    const { data } = await apiClient.post('/auth/login', payload);
    return data.data;
  },
  async logout() {
    const { data } = await apiClient.post('/auth/logout');
    return data;
  },
  async me() {
    const { data } = await apiClient.get('/auth/me');
    return data.data;
  },
  async updateProfile(payload) {
    const { data } = await apiClient.patch('/auth/me', payload);
    return data.data;
  },
  async changePassword(payload) {
    const { data } = await apiClient.patch('/auth/me/password', payload);
    return data;
  },
};
