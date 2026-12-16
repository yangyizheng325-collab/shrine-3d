// 云端 + 本机存储
import { CONFIG } from './config.js';

const LS_SCENE = 'shrine3d.scene.local';
const LS_KEY = 'shrine3d.edit.key';

export const store = {
  apiBase() {
    return (CONFIG.API_BASE || '').trim().replace(/\/+$/, '');
  },

  loadLocal() {
    try {
      const raw = localStorage.getItem(LS_SCENE);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  },

  saveLocal(scene) {
    try { localStorage.setItem(LS_SCENE, JSON.stringify(scene)); } catch (_) { /* 满了就算了 */ }
  },

  getKey() { try { return localStorage.getItem(LS_KEY) || ''; } catch (_) { return ''; } },
  setKey(k) { try { localStorage.setItem(LS_KEY, k); } catch (_) { /* ignore */ } },

  async loadRemoteScene() {
    const base = this.apiBase();
    if (!base) return null;
    const res = await fetch(base + '/scene', { cache: 'no-store' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data && data.scene ? data : null;
  },

  async checkKey(key) {
    const base = this.apiBase();
    if (!base) return { ok: true };
    try {
      const res = await fetch(base + '/auth', { method: 'POST', headers: { 'X-Edit-Key': key } });
      if (res.ok) return { ok: true };
      return { ok: false, error: '口令不对' };
    } catch (e) {
      return { ok: false, error: '连不上云端' };
    }
  },

  async saveRemote(scene, key) {
    const base = this.apiBase();
    const res = await fetch(base + '/scene', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Edit-Key': key },
      body: JSON.stringify({ scene })
    });
    let data = null;
    try { data = await res.json(); } catch (_) { /* ignore */ }
    return { ok: res.ok, status: res.status, error: data && data.error };
  }
};
