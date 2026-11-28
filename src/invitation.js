const months = ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'];

export function formatMeetingId(id) {
  const digits = String(id).replace(/\D/g, '');
  if (digits.length === 11) return `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`;
  if (digits.length === 10 || digits.length === 9) return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  return digits;
}

function formatClock(time) {
  const [hourText, minute] = time.split(':');
  const hour = Number(hourText);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const twelve = hour % 12 || 12;
  return `${String(twelve).padStart(2, '0')}:${minute} ${suffix}`;
}

export function invitationText(meeting, passcode) {
  const [year, month, day] = meeting.date.split('-').map(Number);
  return [
    `Тема: ${meeting.topic}`,
    `Время: ${day} ${months[month - 1]} ${year} ${formatClock(meeting.time)} Москва`,
    '',
    'Присоединиться к конференции Zoom',
    meeting.joinUrl,
    '',
    `Идентификатор конференции: ${formatMeetingId(meeting.zoomId)}`,
    `Код доступа: ${passcode}`,
  ].join('\n');
}

export function passcodeFromInvitation(text) {
  const match = String(text).match(/(?:Код доступа|Пароль|Passcode|Password)\s*:\s*(\S+)/i);
  return match?.[1] || '';
}
