export async function invoke<T>(_cmd: string, _args?: Record<string, unknown>): Promise<T> {
  throw new Error('Browser demo runtime must invoke mock IPC instead of native Tauri core.');
}
