import { apiClient } from './client.js';

export const dashboardApi = {
  async getSummary() {
    const { data } = await apiClient.get('/dashboard/summary');
    return data.data;
  },
};
