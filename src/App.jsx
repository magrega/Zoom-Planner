import { useEffect, useMemo, useRef, useState } from 'react';
import { parseSchedule } from './parseSchedule';
import { monthsIn, planSync } from './syncPlan';
import { invitationText, passcodeFromInvitation } from './invitation';

const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const defaultSettings = { registration: false, waitingRoom: true, joinBeforeHost: false, muteUponEntry: true, hostVideo: false, participantVideo: false, myNotes: false };
const pad = (value) => String(value).padStart(2, '0');
const keyFor = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const formatDate = (key) => new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${key}T12:00:00`));
const meetingKey = (meeting) => `${meeting.date}|${meeting.time}|${meeting.topic}`;
const durationLabel = (minutes) => (minutes % 60 === 0 && minutes >= 60 ? `${minutes / 60} ч` : `${minutes} мин`);
const isExcelFile = (file) => Boolean(file) && (/\.xlsx?$/i.test(file.name || '') || /spreadsheet|excel|officedocument/i.test(file.type || ''));
const monthTitle = (key) => {
  const [year, month] = key.split('-').map(Number);
  const title = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
  return title.charAt(0).toUpperCase() + title.slice(1);
};

function Calendar({ month, selectedDate, meetings, onSelect, onMonthChange }) {
  const year = month.getFullYear();
  const currentMonth = month.getMonth();
  const firstDay = new Date(year, currentMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const days = new Date(year, currentMonth + 1, 0).getDate();
  const today = keyFor(new Date());
  const cells = [...Array(startOffset), ...Array.from({ length: days }, (_, i) => new Date(year, currentMonth, i + 1))];

  return <section className="calendar-card">
    <div className="calendar-head">
      <div><p className="eyebrow">Планировщик</p><h1>{new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(month)}</h1></div>
      <div className="month-controls"><button onClick={() => onMonthChange(-1)} aria-label="Предыдущий месяц">‹</button><button onClick={() => onMonthChange(1)} aria-label="Следующий месяц">›</button></div>
    </div>
    <div className="weekdays">{weekDays.map((day) => <span key={day}>{day}</span>)}</div>
    <div className="days-grid">
      {cells.map((date, index) => !date ? <span className="empty" key={`empty-${index}`} /> : (() => {
        const key = keyFor(date); const count = meetings.filter((meeting) => meeting.date === key).length;
        return <button key={key} className={`day ${key === selectedDate ? 'selected' : ''} ${key === today ? 'today' : ''}`} onClick={() => onSelect(key)}>
          <span>{date.getDate()}</span>{count > 0 && <b>{count}</b>}
        </button>;
      })())}
    </div>
    <p className="calendar-hint"><i /> Есть запланированные встречи · можно добавить несколько встреч на дату</p>
  </section>;
}

function MeetingForm({ date, onSave, onCancel }) {
  const [topic, setTopic] = useState(''); const [time, setTime] = useState('10:00'); const [duration, setDuration] = useState(180); const [agenda, setAgenda] = useState(''); const [settings, setSettings] = useState(defaultSettings);
  const toggle = (key) => setSettings((previous) => ({ ...previous, [key]: !previous[key] }));
  const save = (event) => { event.preventDefault(); if (!topic.trim()) return; onSave({ id: crypto.randomUUID(), date, topic: topic.trim(), time, duration: Number(duration), agenda: agenda.trim(), settings }); };
  return <form onSubmit={save} className="meeting-form">
    <div className="form-title"><div><p className="eyebrow">Новая встреча</p><h2>{formatDate(date)}</h2></div><button type="button" className="close" onClick={onCancel}>×</button></div>
    <label>Название встречи<input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Например, созвон с командой" autoFocus required /></label>
    <div className="form-row"><label>Начало<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label><label>Длительность<select value={duration} onChange={(e) => setDuration(e.target.value)}><option value="15">15 минут</option><option value="30">30 минут</option><option value="45">45 минут</option><option value="60">1 час</option><option value="90">1,5 часа</option><option value="120">2 часа</option><option value="180">3 часа</option></select></label></div>
    <label>Описание <span>необязательно</span><textarea value={agenda} onChange={(e) => setAgenda(e.target.value)} placeholder="Краткая повестка встречи" rows="3" /></label>
    <fieldset><legend>Настройки Zoom</legend>{[
      ['registration', 'Регистрация участников'], ['waitingRoom', 'Зал ожидания'], ['joinBeforeHost', 'Вход до организатора'], ['muteUponEntry', 'Выключать звук при входе'], ['hostVideo', 'Видео организатора'], ['participantVideo', 'Видео участников'], ['myNotes', 'Мои заметки'],
    ].map(([key, label]) => <label className="switch-row" key={key}><span>{label}</span><input type="checkbox" checked={settings[key]} onChange={() => toggle(key)} /><i /></label>)}</fieldset>
    <button className="primary" type="submit">Добавить в план</button>
  </form>;
}

function ImportDialog({ parsed, meetings, picked, busy, onToggle, onAll, onConfirm, onCancel }) {
  const months = monthsIn(parsed);
  const plan = planSync(parsed, meetings, picked);
  return <section className="meeting-form import-dialog">
    <div className="form-title"><div><p className="eyebrow">Excel</p><h2>Синхронизация</h2></div><button type="button" className="close" onClick={onCancel} disabled={busy}>×</button></div>
    <p className="import-note">Файл обновляет только выбранные месяцы. Встреча, которой нет в Excel, удаляется из Zoom. Встреча, которая есть в Excel и отсутствует в Zoom, создаётся. Совпадающие дата, время и клиент остаются со своей ссылкой.</p>
    <button type="button" className="primary import-all" onClick={onAll} disabled={busy}>Обновить все месяцы</button>
    <p className="import-or">или выберите месяцы</p>
    <div className="month-list">{months.map((key) => <label className="month-option" key={key}><input type="checkbox" checked={picked.includes(key)} onChange={() => onToggle(key)} disabled={busy} /><span>{monthTitle(key)}</span></label>)}</div>
    <p className="import-summary">{picked.length ? `Добавим: ${plan.create.length}. Удалим: ${plan.remove.length}.` : 'Отметьте один или несколько месяцев.'}</p>
    <div className="import-actions"><button type="button" className="outline" onClick={onCancel} disabled={busy}>Отмена</button><button type="button" className="primary" onClick={() => onConfirm(picked)} disabled={busy || picked.length === 0}>Ок</button></div>
  </section>;
}

export default function App() {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(keyFor(new Date()));
  const [formOpen, setFormOpen] = useState(false);
  const [meetings, setMeetings] = useState([]);
  const [status, setStatus] = useState(null);
  const [configured, setConfigured] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [pickedMonths, setPickedMonths] = useState([]);
  const fileRef = useRef(null);
  const loadRef = useRef(async () => {});
  const syncRef = useRef(async () => {});
  const importingRef = useRef(false);

  useEffect(() => { fetch('http://localhost:8787/api/health').then((r) => r.json()).then((data) => setConfigured(data.configured)).catch(() => setConfigured(false)); }, []);

  syncRef.current = async ({ announce = true, dropMonths = null } = {}) => {
    if (announce) setStatus({ kind: 'loading', text: 'Загружаем встречи из Zoom…' });
    try {
      const response = await fetch('http://localhost:8787/api/meetings');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const remote = data.meetings || [];
      setMeetings((previous) => {
        const remoteKeys = new Set(remote.map(meetingKey));
        const drafts = previous.filter((meeting) => !meeting.zoomId && !remoteKeys.has(meetingKey(meeting)) && !dropMonths?.has(meeting.date.slice(0, 7)));
        return [...remote, ...drafts].sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
      });
      if (announce) setStatus({ kind: 'success', text: remote.length ? `В Zoom сейчас встреч: ${remote.length}.` : 'В Zoom нет запланированных встреч.' });
      return remote;
    } catch (error) {
      if (announce) setStatus({ kind: 'error', text: error.message || 'Не удалось загрузить встречи из Zoom.' });
      return null;
    }
  };

  useEffect(() => { if (configured) syncRef.current(); }, [configured]);

  loadRef.current = async (file) => {
    if (!isExcelFile(file)) {
      setStatus({ kind: 'error', text: 'Нужен файл Excel (.xlsx).' });
      return;
    }
    try {
      const parsed = parseSchedule(await file.arrayBuffer()).map((meeting) => ({ ...meeting, id: crypto.randomUUID(), settings: defaultSettings }));
      if (!parsed.length) {
        setStatus({ kind: 'error', text: 'В файле нет встреч. Нужны листы месяцев: дата в столбце A и время в столбце «Начало».' });
        return;
      }
      setImportFile({ meetings: parsed });
      setPickedMonths([]);
      setFormOpen(false);
      setStatus(null);
    } catch {
      setStatus({ kind: 'error', text: 'Не удалось прочитать Excel.' });
    }
  };

  const confirmImport = async (monthKeys) => {
    const parsed = importFile?.meetings || [];
    const selected = [...monthKeys];
    if (!parsed.length || !selected.length || importingRef.current) return;
    importingRef.current = true;
    setStatus({ kind: 'loading', text: 'Синхронизируем встречи с Zoom…' });
    const remote = await syncRef.current({ announce: false });
    if (!remote) {
      importingRef.current = false;
      setStatus({ kind: 'error', text: 'Не удалось прочитать встречи Zoom. Можно повторить.' });
      return;
    }
    const { create, remove } = planSync(parsed, remote, selected);
    const problems = [];
    let removed = 0;
    let added = 0;
    try {
      const zoomIds = remove.filter((meeting) => meeting.zoomId).map((meeting) => meeting.zoomId);
      for (let index = 0; index < zoomIds.length; index += 20) {
        const response = await fetch('http://localhost:8787/api/meetings/remove', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ meetingIds: zoomIds.slice(index, index + 20) }),
        });
        const data = await response.json();
        if (!response.ok && response.status !== 207) throw new Error(data.error);
        removed += data.removed?.length || 0;
        const scopeError = data.failed?.find((item) => item.error?.includes('scope'));
        if (scopeError) throw new Error(scopeError.error);
        problems.push(...(data.failed || []).map((item) => item.error));
      }
      const payload = create.map((meeting) => ({ ...meeting, startTime: `${meeting.date}T${meeting.time}:00`, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, agenda: meeting.agenda || meeting.client || '' }));
      for (let index = 0; index < payload.length; index += 20) {
        const response = await fetch('http://localhost:8787/api/meetings/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ meetings: payload.slice(index, index + 20) }),
        });
        const data = await response.json();
        if (!response.ok && response.status !== 207) throw new Error(data.error);
        added += data.created?.length || 0;
        problems.push(...(data.failed || []).map((item) => item.error));
      }
      await syncRef.current({ announce: false, dropMonths: new Set(selected) });
      const [year, monthIndex] = selected.slice().sort()[0].split('-').map(Number);
      setMonth(new Date(year, monthIndex - 1, 1));
      setImportFile(null);
      setPickedMonths([]);
      setStatus({
        kind: problems.length ? 'warning' : 'success',
        text: !added && !removed && !problems.length
          ? 'В выбранных месяцах расписание уже совпадает с Zoom.'
          : `Синхронизация: создано ${added}, удалено ${removed}.${problems.length ? ` Ошибок: ${problems.length}.` : ''}`,
      });
    } catch (error) {
      await syncRef.current({ announce: false, dropMonths: new Set(selected) });
      setStatus({ kind: 'error', text: error.message || 'Не удалось синхронизировать встречи.' });
    } finally {
      importingRef.current = false;
    }
  };

  useEffect(() => {
    let depth = 0;
    const hasFiles = (event) => [...(event.dataTransfer?.types || [])].includes('Files');
    const onDragEnter = (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const onDragOver = (event) => { if (hasFiles(event)) event.preventDefault(); };
    const onDragLeave = (event) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const onDrop = (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const file = [...event.dataTransfer.files].find(isExcelFile);
      if (file) loadRef.current(file);
      else setStatus({ kind: 'error', text: 'Нужен файл Excel (.xlsx).' });
    };
    const onPaste = (event) => {
      const file = [...(event.clipboardData?.files || [])].find(isExcelFile);
      if (!file) return;
      event.preventDefault();
      loadRef.current(file);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, []);

  const selectedMeetings = useMemo(() => meetings.filter((meeting) => meeting.date === selectedDate).sort((a, b) => a.time.localeCompare(b.time)), [meetings, selectedDate]);
  const drafts = useMemo(() => meetings.filter((meeting) => !meeting.zoomId), [meetings]);
  const selectDate = (date) => { setSelectedDate(date); setFormOpen(false); };
  const addMeeting = (meeting) => { setMeetings((previous) => [...previous, meeting]); setFormOpen(false); };
  const remove = (id) => setMeetings((previous) => previous.filter((meeting) => meeting.id !== id));
  const deleteMeeting = async (meeting) => {
    if (!meeting.zoomId) {
      remove(meeting.id);
      return;
    }
    if (!window.confirm(`Удалить «${meeting.topic}» из Zoom? Ссылка на встречу перестанет работать.`)) return;
    setStatus({ kind: 'loading', text: 'Удаляем встречу…' });
    try {
      const response = await fetch('http://localhost:8787/api/meetings/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingIds: [meeting.zoomId] }),
      });
      const data = await response.json();
      if (!response.ok && response.status !== 207) throw new Error(data.error);
      if (data.failed?.length) throw new Error(data.failed[0].error);
      remove(meeting.id);
      setStatus({ kind: 'success', text: 'Встреча удалена из Zoom.' });
    } catch (error) {
      setStatus({ kind: 'error', text: error.message || 'Не удалось удалить встречу.' });
    }
  };
  const copyInvite = async (meeting) => {
    try {
      const response = await fetch(`http://localhost:8787/api/meetings/${meeting.zoomId}/invitation`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const passcode = passcodeFromInvitation(data.invitation);
      if (!passcode) throw new Error('Zoom не вернул код доступа.');
      await navigator.clipboard.writeText(invitationText(meeting, passcode));
      setStatus({ kind: 'success', text: 'Ссылка скопирована.' });
    } catch (error) {
      setStatus({ kind: 'error', text: error.message || 'Не удалось скопировать ссылку.' });
    }
  };
  const submit = async () => {
    setStatus({ kind: 'loading', text: 'Создаём встречи в Zoom…' });
    const payload = drafts.map((meeting) => ({ ...meeting, startTime: `${meeting.date}T${meeting.time}:00`, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, agenda: meeting.agenda || meeting.client || '' }));
    const created = [];
    const failed = [];
    try {
      for (let index = 0; index < payload.length; index += 20) {
        const response = await fetch('http://localhost:8787/api/meetings/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ meetings: payload.slice(index, index + 20) }),
        });
        const data = await response.json();
        if (!response.ok && response.status !== 207) throw new Error(data.error);
        created.push(...(data.created || []));
        failed.push(...(data.failed || []));
      }
      const failedIds = new Set(failed.map((item) => item.id));
      if (failed.length) setMeetings((previous) => previous.filter((meeting) => meeting.zoomId || failedIds.has(meeting.id)));
      else await syncRef.current({ announce: false });
      setStatus({
        kind: failed.length ? 'warning' : 'success',
        text: failed.length ? `Создано: ${created.length}. Ошибок: ${failed.length}.` : `Готово: создано встреч — ${created.length}.`,
      });
    } catch (error) {
      setStatus({ kind: 'error', text: error.message || 'Не удалось создать встречи.' });
    }
  };

  return <main><aside><div className="brand"><img src="/logo.webp" alt="" /><span>Metacast Planner</span></div><div className={`connection ${configured ? 'ready' : ''}`}><i />{configured === null ? 'Проверяем Zoom…' : configured ? 'Zoom подключён' : 'Нужна настройка Zoom'}</div><div className="side-note"><b>{meetings.length}</b><span>встреч{meetings.length === 1 ? 'а' : meetings.length >= 2 && meetings.length <= 4 ? 'и' : ''} в плане</span></div></aside>
    <div className="workspace">
      <div className="brand mobile-brand"><img src="/logo.webp" alt="" /><span>Metacast Planner</span></div>
      <section className={`dropzone ${dragging ? 'dragging' : ''}`}>
        <div><p className="eyebrow">Excel</p><strong>График работы</strong><p>Перетащите файл, вставьте его через Ctrl+V или выберите на диске. Дальше подтвердите, за какие месяцы обновить Zoom.</p></div>
        <button type="button" className="outline" onClick={() => fileRef.current?.click()}>Выбрать файл</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) loadRef.current(file); }} />
      </section>
      <Calendar month={month} selectedDate={selectedDate} meetings={meetings} onSelect={selectDate} onMonthChange={(amount) => setMonth((date) => new Date(date.getFullYear(), date.getMonth() + amount, 1))} />
    <section className="schedule"><div className="schedule-head"><div><p className="eyebrow">Выбранный день</p><h2>{formatDate(selectedDate)}</h2></div><div className="schedule-actions"><button className="outline" onClick={() => syncRef.current()} disabled={status?.kind === 'loading'}>Из Zoom</button><button className="outline" onClick={() => setFormOpen(true)}>+ Добавить встречу</button></div></div>{selectedMeetings.length === 0 ? <div className="empty-state"><div>＋</div><h3>Встреч пока нет</h3><p>Добавьте одну или несколько встреч на этот день.</p></div> : <div className="meeting-list">{selectedMeetings.map((meeting) => <article className="meeting" key={meeting.id}><time>{meeting.time}</time><div><h3>{meeting.topic}</h3><p>{durationLabel(meeting.duration)}{meeting.client ? ` · ${meeting.client}` : ''} {meeting.zoomId ? ' · в Zoom' : ''} {!meeting.zoomId && meeting.settings.registration && '· регистрация'} {!meeting.zoomId && meeting.settings.waitingRoom && '· зал ожидания'}</p>{meeting.joinUrl && <a href={meeting.joinUrl} target="_blank" rel="noreferrer">Открыть в Zoom</a>}</div><div className="meeting-actions">{meeting.zoomId && meeting.joinUrl && <button type="button" className="copy-link" onClick={() => copyInvite(meeting)}>Скопировать ссылку</button>}<button type="button" className="delete-meeting" onClick={() => deleteMeeting(meeting)} disabled={status?.kind === 'loading'}>Удалить встречу</button></div></article>)}</div>}</section>
    {drafts.length > 0 && <section className="submit-bar"><div><strong>{drafts.length} {drafts.length === 1 ? 'встреча' : 'встречи'} готово к созданию</strong><span>В Zoom уйдут только встречи, которых ещё нет в аккаунте.</span></div><button className="primary create" onClick={submit} disabled={status?.kind === 'loading'}>{status?.kind === 'loading' ? 'Отправляем…' : 'Создать в Zoom →'}</button></section>}
    {status && <div className={`toast ${status.kind}`}>{status.text}<button onClick={() => setStatus(null)}>×</button></div>}
    </div>{formOpen && <div className="modal"><div className="backdrop" onClick={() => setFormOpen(false)} /><MeetingForm date={selectedDate} onSave={addMeeting} onCancel={() => setFormOpen(false)} /></div>}
    {importFile && <div className="modal"><div className="backdrop" onClick={() => status?.kind !== 'loading' && setImportFile(null)} /><ImportDialog parsed={importFile.meetings} meetings={meetings} picked={pickedMonths} busy={status?.kind === 'loading'} onToggle={(key) => setPickedMonths((previous) => previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key])} onAll={() => confirmImport(monthsIn(importFile.meetings))} onConfirm={confirmImport} onCancel={() => status?.kind !== 'loading' && setImportFile(null)} /></div>}</main>;
}
