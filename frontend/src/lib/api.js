import axios from "axios";

const api = axios.create({
  baseURL: "/api",
});

export function photoUrl(path) {
  if (!path) return null;
  return path.startsWith("http") ? path : path;
}

export async function getHealth() {
  const { data } = await api.get("/health");
  return data;
}

export async function recognize(imageDataUrl, threshold = null) {
  const payload = { image: imageDataUrl };
  if (threshold != null) payload.threshold = threshold;
  const { data } = await api.post("/recognize", payload);
  return data;
}

export async function listWorkers() {
  const { data } = await api.get("/workers");
  return data;
}

export async function createWorker({ name, role, site, assignment, image }) {
  const { data } = await api.post("/workers", { name, role, site, assignment, image });
  return data;
}

export async function setWorkerAssignment(workerId, assignment) {
  const { data } = await api.patch(`/workers/${workerId}/assignment`, { assignment });
  return data;
}

export async function setWorkerActive(workerId, active) {
  const { data } = await api.patch(`/workers/${workerId}`, { active });
  return data;
}

export async function deleteWorker(workerId) {
  const { data } = await api.delete(`/workers/${workerId}`);
  return data;
}

export async function listEvents(limit = 50) {
  const { data } = await api.get("/events", { params: { limit } });
  return data;
}

export async function getAttendance(date) {
  const { data } = await api.get("/attendance", { params: date ? { date } : {} });
  return data;
}

export async function getWorkerAttendance(workerId, limit = 30) {
  const { data } = await api.get(`/attendance/${workerId}`, { params: { limit } });
  return data;
}

export default api;
