import * as XLSX from 'xlsx';

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const DURATION_MINUTES = 180;

const pad = (value) => String(value).padStart(2, '0');

function readWorkbook(data) {
  const type = typeof Buffer !== 'undefined' && Buffer.isBuffer(data) ? 'buffer' : 'array';
  return XLSX.read(data, { type, cellDates: false });
}

function cellValue(sheet, row, column) {
  const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
  return cell ? cell.v : null;
}

function dateFromSerial(serial) {
  if (typeof serial !== 'number' || !Number.isFinite(serial)) return null;
  const whole = Math.floor(serial);
  if (whole < 30000 || whole > 80000) return null;
  const utc = new Date(Date.UTC(1899, 11, 30) + whole * 86400000);
  return `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
}

function timeFromValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const fraction = value - Math.floor(value);
    if (fraction <= 0) return null;
    const minutes = Math.round(fraction * 24 * 60) % (24 * 60);
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  if (typeof value === 'string') {
    const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return null;
    return `${pad(hours)}:${pad(minutes)}`;
  }
  return null;
}

function clientName(sheet, headerRow, column) {
  for (let current = column; current >= 0; current -= 1) {
    const value = cellValue(sheet, headerRow - 1, current);
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function topicFor(date, time, sharedDate) {
  const [year, month, day] = date.split('-').map(Number);
  const title = `Встреча ${day} ${MONTHS[month - 1]} ${year}`;
  return sharedDate ? `${title} ${time}` : title;
}

export function parseSchedule(data) {
  const workbook = readWorkbook(data);
  const found = [];

  workbook.SheetNames.forEach((name) => {
    const sheet = workbook.Sheets[name];
    if (!sheet?.['!ref']) return;
    const range = XLSX.utils.decode_range(sheet['!ref']);
    let headerRow = -1;
    const startColumns = [];

    for (let row = range.s.r; row <= Math.min(range.e.r, range.s.r + 5); row += 1) {
      for (let column = range.s.c; column <= range.e.c; column += 1) {
        const value = cellValue(sheet, row, column);
        if (typeof value === 'string' && value.trim().toLowerCase() === 'начало') startColumns.push(column);
      }
      if (startColumns.length) {
        headerRow = row;
        break;
      }
    }
    if (headerRow < 1) return;

    for (let row = headerRow + 1; row <= range.e.r; row += 1) {
      const date = dateFromSerial(cellValue(sheet, row, 0));
      if (!date) continue;
      startColumns.forEach((column) => {
        const time = timeFromValue(cellValue(sheet, row, column));
        if (!time) return;
        found.push({ date, time, client: clientName(sheet, headerRow, column), sheet: name });
      });
    }
  });

  const byDate = new Map();
  found.forEach((meeting) => {
    const group = byDate.get(meeting.date) || [];
    group.push(meeting);
    byDate.set(meeting.date, group);
  });

  return [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([, group]) => group
      .sort((left, right) => left.time.localeCompare(right.time) || left.client.localeCompare(right.client, 'ru'))
      .map((meeting) => ({
        date: meeting.date,
        time: meeting.time,
        duration: DURATION_MINUTES,
        topic: topicFor(meeting.date, meeting.time, group.length > 1),
        client: meeting.client,
        agenda: meeting.client,
      })));
}
