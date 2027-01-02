export function formatNumber(value, language) {
  return new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'en-US').format(Number(value) || 0);
}

export function formatDate(timestamp, language) {
  try {
    return new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
      year: 'numeric',
      month: 'short',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

const ERROR_MAP = {
  'Bàn chơi đã đủ 6 người.': 'errRoomFull',
  'Bàn đã đủ 6 người chơi.': 'errRoomFull',
  'Bạn vẫn còn chip.': 'errStillChips',
  'Chỉ chủ phòng mới có quyền thêm Bot.': 'errHostOnly',
  'Chỉ chủ phòng mới có quyền xóa Bot.': 'errHostOnly',
  'Chỉ chủ phòng mới có thể bắt đầu ván mới.': 'errHostOnly',
  'Chỉ có thể nạp thêm chip giữa các ván đấu.': 'errRebuy',
  'Không phải lượt hành động của bạn.': 'errTurn',
  'Không tìm thấy Bot này.': 'errBotNotFound',
  'Không tìm thấy người chơi.': 'errPlayerNotFound',
  'Phòng không tồn tại.': 'errRoomNotFound',
  'Ván đấu đang diễn ra.': 'errInProgress',
  'Vui lòng nhập tên hiển thị.': 'errNameRequired',
  'Cần ít nhất 2 người chơi có chip để bắt đầu ván mới.': 'errNeedPlayers',
  'Máy chủ đang có quá nhiều phòng, hãy thử lại sau.': 'errRoomLimit',
  'Thao tác quá nhanh, hãy thử lại sau.': 'errRateLimit',
  'Phiên đăng nhập không hợp lệ.': 'errSession',
  'Phiên chơi này thuộc tài khoản khác.': 'errWrongAccount',
  'Tin nhắn quá lớn.': 'errMessageSize',
  'Máy chủ gặp lỗi khi xử lý yêu cầu.': 'errServer',
  'Sự kiện không hợp lệ.': 'errAction',
  'Không thể Check khi đang có mức cược cần theo.': 'errCannotCheck',
  'Không thể Call lúc này.': 'errCannotCall',
  'Bạn không còn chip để All-In.': 'errCannotAllIn',
  'Không thể Raise lúc này.': 'errCannotRaise',
  'Chưa kết nối tới máy chủ.': 'errNetwork',
  'Máy chủ không phản hồi.': 'errServer',
  'Mất kết nối máy chủ.': 'errNetwork',
  'Đã ngắt kết nối.': 'errNetwork',
  'Phản hồi máy chủ không hợp lệ.': 'errServer',
  'Không thể tạo phòng.': 'errGeneric',
  'Không thể tham gia phòng.': 'errGeneric',
  'Phiên chơi cũ không còn tồn tại.': 'errRoomNotFound',
};

const API_ERROR_MAP = {
  INVALID_CREDENTIALS: 'authInvalidCredentials',
  USERNAME_TAKEN: 'authUsernameTaken',
  INVALID_USERNAME: 'authInvalidUsername',
  INVALID_PASSWORD: 'authInvalidPassword',
  INVALID_DISPLAY_NAME: 'authInvalidDisplayName',
  INVITE_REQUIRED: 'authInviteRequired',
  RATE_LIMITED: 'authRateLimited',
  UNAUTHENTICATED: 'errUnauthorized',
  ALREADY_FRIENDS: 'friendAlready',
  REQUEST_PENDING: 'friendPending',
  USER_NOT_FOUND: 'friendUserNotFound',
  SELF_FRIEND: 'friendSelf',
  REQUEST_NOT_FOUND: 'friendRequestNotFound',
};

export function translateApiError(error, t) {
  if (error?.code && API_ERROR_MAP[error.code]) return t(API_ERROR_MAP[error.code]);
  if (error?.status === 401) return t('errUnauthorized');
  if (error?.message) return error.message;
  return t('errGeneric');
}

export function translateServerError(message, t) {
  if (!message) return t('errGeneric');
  const exact = ERROR_MAP[message];
  if (exact) return t(exact);
  if (/^Không tìm thấy phòng /.test(message)) return t('errRoomNotFound');
  if (/^Mức cược phải từ /.test(message)) return t('errRaiseRange');
  if (/^Hành động không hợp lệ:/.test(message)) return t('errAction');
  return message;
}

const HAND_KEYS = [
  ['royalFlush', /royal\s*flush/i],
  ['straightFlush', /straight\s*flush/i],
  ['fourOfAKind', /four of a kind|quads/i],
  ['fullHouse', /full house/i],
  ['flush', /\bflush\b/i],
  ['straight', /\bstraight\b/i],
  ['threeOfAKind', /three of a kind|trips/i],
  ['twoPair', /two pair/i],
  ['onePair', /one pair|\bpair\b/i],
  ['highCard', /high card/i],
];

function matchHand(text) {
  for (const [key, pattern] of HAND_KEYS) {
    if (pattern.test(text)) return key;
  }
  return null;
}

export function translateHandEvaluation(evaluation, t) {
  if (!evaluation) return '';
  const text = `${evaluation.name || ''} ${evaluation.descr || ''}`;
  const key = matchHand(text);
  return key ? t(key) : evaluation.descr || evaluation.name || '';
}

export function translateHandDescription(description, t) {
  if (!description) return '';
  const key = matchHand(description);
  return key ? t(key) : description;
}

export function translateAction(lastAction, t, language = 'en') {
  if (!lastAction) return '';
  const text = String(lastAction);
  if (text === 'Fold') return t('folded');
  if (text === 'Check') return t('checked');
  if (text === 'Hết giờ · Check') return t('checked');
  if (text === 'Hết giờ · Fold') return t('folded');
  if (text === 'Chờ ván mới') return t('waiting');
  const call = /^Call\s+(\d+)/i.exec(text);
  if (call) return `${t('called')} ${formatNumber(call[1], language)}`;
  const raise = /^Raise\s+(\d+)/i.exec(text);
  if (raise) return `${t('raised')} ${formatNumber(raise[1], language)}`;
  const bet = /^Bet\s+(\d+)/i.exec(text);
  if (bet) return `${t('betAction')} ${formatNumber(bet[1], language)}`;
  const allIn = /^All-In\s*(\d+)?/i.exec(text);
  if (allIn) return `${t('allInAction')}${allIn[1] ? ` ${formatNumber(allIn[1], language)}` : ''}`;
  const rebuy = /^Nạp\s*\+?(\d+)/i.exec(text);
  if (rebuy) return t('rebuy', { amount: formatNumber(rebuy[1], language) });
  return text;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
