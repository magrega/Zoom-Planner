export function meetingSyncKey(meeting) {
  return `${meeting.date}|${meeting.time}|${(meeting.client || '').trim()}`;
}

export function monthsIn(meetings) {
  return [...new Set(meetings.map((meeting) => meeting.date.slice(0, 7)))].sort();
}

export function planSync(excelMeetings, accountMeetings, monthKeys) {
  const selected = new Set(monthKeys);
  const inMonth = (meeting) => selected.has(meeting.date.slice(0, 7));
  const excel = excelMeetings.filter(inMonth);
  const current = accountMeetings.filter(inMonth);
  const currentKeys = new Set(current.map(meetingSyncKey));
  const excelKeys = new Set(excel.map(meetingSyncKey));
  const seen = new Set();
  const create = [];

  excel.forEach((meeting) => {
    const key = meetingSyncKey(meeting);
    if (currentKeys.has(key) || seen.has(key)) return;
    seen.add(key);
    create.push(meeting);
  });

  return {
    create,
    remove: current.filter((meeting) => !excelKeys.has(meetingSyncKey(meeting))),
  };
}
