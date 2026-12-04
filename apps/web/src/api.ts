export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}
const errors: Record<string, string> = {
  invite_unavailable: 'Taklif eskirgan yoki bekor qilingan. Yangi havola so‘rang.',
  room_unavailable: 'Xona yopilgan yoki unga kirish huquqingiz tugagan.',
  room_full: 'Xonada besh kishi bor. Joy bo‘shaganda yana urinib ko‘ring.',
  room_limit: 'Avval foydalanilmayotgan xonalaringizdan birini yakunlang.',
  invalid_input: 'Kiritilgan ma’lumotni tekshiring.',
  guest_required: 'Mehmon sessiyasi tugadi. Qayta kiring.',
  rate_limited: 'So‘rovlar ko‘payib ketdi. Biroz kutib, yana urinib ko‘ring.',
  speech_unavailable: 'Ovoz xizmati hozir ishlamayapti. Matn orqali davom etishingiz mumkin.',
  speech_consent_required: 'Sozlamalarda ovozga ishlov berishga rozilik bering.',
  media_unavailable: 'Bu serverda audio va video aloqa sozlanmagan.',
  call_open_elsewhere: 'Qo‘ng‘iroq boshqa oynada ochiq.',
  invalid_audio: 'Ovoz formatini o‘qib bo‘lmadi.',
  owner_required: 'Bu amalni xona egasi bajara oladi.',
  origin_denied: 'Sayt manzili server sozlamasiga mos kelmadi.',
  stale_revision: 'Bu yozuv boshqa oynada o‘zgargan. Joriy matnni tekshiring.',
  membership_changed: 'Xonaga qayta kirilgani sabab avvalgi amal bekor qilindi.',
  operation_conflict: 'Bu amal avval boshqa mazmun bilan bajarilgan. Tarixni tekshiring.',
  client_update_required: 'Davom etish uchun sahifani yangilang. Yozma suhbat ochiq.',
  consent_changed: 'Ovoz uchun ruxsat o‘zgardi. Yangi navbatni boshlang.',
  local_session_expired: 'Ovoz uchun ruxsat muddati tugadi. Qayta tanlang yoki yozing.',
  draft_unavailable: 'Qoralama muddati yoki ruxsati tugagan. Qayta ayting yoki yozing.',
  speech_busy: 'Ovoz xizmati band. Birozdan keyin qayta urining yoki yozing.',
  microphone_busy: 'Mikrofon boshqa suhbatda ishlayapti. Yozing yoki avval mikrofonni bo‘shating.',
  message_missing: 'Xabar endi mavjud emas. Tarixni yangilang.',
  operation_limit: 'Xonadagi amallar chegarasiga yetildi.',
  draft_limit: 'Juda ko‘p ochiq qoralama bor. Avvalgisini yoping.',
  turn_already_used: 'Bu navbat ishlatildi. Yangi navbatni boshlang.',
  not_allowed: 'Mikrofon yoki kamera ruxsatini brauzer sozlamalarida tekshiring.',
};
export function explain(error: unknown) {
  return (
    (error instanceof Error && errors[error.message]) ||
    'Ulanish amalga oshmadi. Qayta urinib ko‘ring.'
  );
}
export async function request(
  path: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
  headers: Record<string, string> = {},
): Promise<Response> {
  const wav = data instanceof Blob;
  const res = await fetch('/api/v1' + path, {
    method,
    credentials: path.startsWith('/in-person/') ? 'omit' : 'same-origin',
    cache: 'no-store',
    signal,
    headers: {
      ...(data === undefined ? {} : { 'Content-Type': wav ? 'audio/wav' : 'application/json' }),
      ...headers,
    },
    body: data === undefined ? undefined : wav ? data : JSON.stringify(data),
  });
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/in-person/'))
      window.dispatchEvent(new Event('guest-expired'));
    const b = await res.json().catch(() => ({}));
    throw new ApiError(res.status, b.error || 'server_error');
  }
  return res;
}
export async function api<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await request(path, method, data, undefined, headers);
  return res.status === 204 ? (undefined as T) : (res.json() as Promise<T>);
}
export function inviteCode(value: string) {
  const input = value.trim();
  if (/^[\w-]{32}$/.test(input)) return input;
  try {
    const url = new URL(input);
    if (url.origin === location.origin && url.pathname === '/join' && /^#[\w-]{32}$/.test(url.hash))
      return url.hash.slice(1);
  } catch {
    /* Display the validation hint in the form. */
  }
  return '';
}
