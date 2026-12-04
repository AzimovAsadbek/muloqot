// Keep the shared microphone exclusive across tabs of this origin. No identity or speech is stored.
export async function reserveMicrophone(): Promise<() => void> {
  if (!navigator.locks) throw new Error('microphone_busy');
  const held = Promise.withResolvers<void>();
  const result = Promise.withResolvers<() => void>();
  void navigator.locks
    .request('imkon-microphone', { ifAvailable: true }, async (lock) => {
      if (!lock) {
        result.reject(new Error('microphone_busy'));
        return;
      }
      result.resolve(held.resolve);
      await held.promise;
    })
    .catch(result.reject);
  return result.promise;
}
