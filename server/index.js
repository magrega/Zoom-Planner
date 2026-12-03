import 'dotenv/config';
import cors from 'cors';
import express from 'express';

const app = express();
const port = Number(process.env.PORT || 8787);

// During development the frontend uses Vite's /api proxy, so its port is irrelevant.
// Keep CORS permissive for direct local troubleshooting on any Vite fallback port.
app.use(cors({ origin: true }));
app.use(express.json({ limit: '1mb' }));

function zoomConfigured() {
  return ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET'].every((key) => process.env[key]);
}

async function getAccessToken() {
  const { ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET } = process.env;
  const credentials = Buffer.from(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`).toString('base64');
  const response = await fetch(
    `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(ZOOM_ACCOUNT_ID)}`,
    { method: 'POST', headers: { Authorization: `Basic ${credentials}` } },
  );

  if (!response.ok) {
    const details = (await response.text()).replace(/\s+/g, ' ').slice(0, 240);
    throw new Error(`Zoom OAuth error (${response.status}): ${details}`);
  }

  const data = await response.json();
  return data.access_token;
}

function zonedParts(iso, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const value = (type) => parts.find((part) => part.type === type)?.value;
  const hour = value('hour') === '24' ? '00' : value('hour');
  return { date: `${value('year')}-${value('month')}-${value('day')}`, time: `${hour}:${value('minute')}` };
}

function fromZoomMeeting(meeting) {
  if (!meeting.start_time) return null;
  const { date, time } = zonedParts(meeting.start_time, meeting.timezone);
  return {
    id: `zoom-${meeting.id}`,
    zoomId: meeting.id,
    joinUrl: meeting.join_url,
    topic: meeting.topic || 'Встреча Zoom',
    date,
    time,
    duration: meeting.duration || 60,
    agenda: meeting.agenda || '',
    client: meeting.agenda || '',
    settings: {
      registration: false,
      waitingRoom: false,
      joinBeforeHost: false,
      muteUponEntry: false,
      hostVideo: false,
      participantVideo: false,
      myNotes: false,
    },
  };
}

async function listZoomMeetings(token, host) {
  const meetings = [];
  let nextPageToken = '';
  do {
    const url = new URL(`https://api.zoom.us/v2/users/${encodeURIComponent(host)}/meetings`);
    url.searchParams.set('type', 'scheduled');
    url.searchParams.set('page_size', '300');
    if (nextPageToken) url.searchParams.set('next_page_token', nextPageToken);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data.message || `Zoom API error (${response.status})`;
      const error = new Error(
        message.includes('list_meetings')
          ? 'Добавьте scope meeting:read:list_meetings:admin и снова активируйте приложение Zoom.'
          : message,
      );
      error.status = response.status;
      throw error;
    }
    meetings.push(...(data.meetings || []).map(fromZoomMeeting).filter(Boolean));
    nextPageToken = data.next_page_token || '';
  } while (nextPageToken);
  meetings.sort((left, right) => `${left.date}T${left.time}`.localeCompare(`${right.date}T${right.time}`));
  return meetings;
}

function toZoomPayload(meeting) {
  return {
    topic: meeting.topic,
    type: 2,
    start_time: meeting.startTime,
    duration: meeting.duration,
    timezone: meeting.timezone,
    agenda: meeting.agenda || undefined,
    settings: {
      host_video: meeting.settings?.hostVideo === true,
      participant_video: meeting.settings?.participantVideo === true,
      join_before_host: meeting.settings?.joinBeforeHost === true,
      mute_upon_entry: meeting.settings?.muteUponEntry !== false,
      waiting_room: meeting.settings?.waitingRoom !== false,
      approval_type: meeting.settings?.registration ? 0 : 2,
      registrants_email_notification: meeting.settings?.registration === true,
      allow_participants_to_transcribe_meetings_with_my_notes: {
        enable: meeting.settings?.myNotes === true,
        participant_scope: 'organization',
      },
      push_change_to_calendar: false,
    },
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ configured: zoomConfigured() });
});

app.get('/api/meetings', async (_req, res) => {
  if (!zoomConfigured()) {
    return res.status(503).json({
      error: 'Zoom не настроен. Заполните ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID и ZOOM_CLIENT_SECRET в .env.',
    });
  }
  try {
    const token = await getAccessToken();
    const host = process.env.ZOOM_HOST_USER_ID || 'me';
    const meetings = await listZoomMeetings(token, host);
    res.json({ meetings });
  } catch (error) {
    res.status(error.status && error.status < 500 ? error.status : 502).json({
      error: error.message || 'Не удалось загрузить встречи из Zoom.',
    });
  }
});

app.post('/api/meetings/batch', async (req, res) => {
  const { meetings } = req.body;
  if (!Array.isArray(meetings) || meetings.length === 0) {
    return res.status(400).json({ error: 'Добавьте хотя бы одну встречу.' });
  }
  if (meetings.length > 25) {
    return res.status(400).json({ error: 'За один запрос можно создать не более 25 встреч.' });
  }
  if (!zoomConfigured()) {
    return res.status(503).json({
      error: 'Zoom не настроен. Заполните ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID и ZOOM_CLIENT_SECRET в .env.',
    });
  }

  try {
    const token = await getAccessToken();
    const host = process.env.ZOOM_HOST_USER_ID || 'me';
    const results = await Promise.allSettled(
      meetings.map(async (meeting) => {
        const response = await fetch(`https://api.zoom.us/v2/users/${encodeURIComponent(host)}/meetings`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(toZoomPayload(meeting)),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || `Zoom API error (${response.status})`);
        return { id: meeting.id, joinUrl: data.join_url, startUrl: data.start_url, zoomId: data.id };
      }),
    );

    const created = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
    const failed = results
      .map((result, index) => result.status === 'rejected' ? { id: meetings[index].id, error: result.reason.message } : null)
      .filter(Boolean);

    res.status(failed.length ? 207 : 201).json({ created, failed });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Не удалось обратиться к Zoom.' });
  }
});

app.post('/api/meetings/remove', async (req, res) => {
  const { meetingIds } = req.body;
  if (!Array.isArray(meetingIds) || meetingIds.length === 0) {
    return res.status(400).json({ error: 'Нет встреч для удаления.' });
  }
  if (meetingIds.length > 25) {
    return res.status(400).json({ error: 'За один запрос можно удалить не более 25 встреч.' });
  }
  if (!zoomConfigured()) {
    return res.status(503).json({
      error: 'Zoom не настроен. Заполните ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID и ZOOM_CLIENT_SECRET в .env.',
    });
  }

  try {
    const token = await getAccessToken();
    const results = await Promise.allSettled(
      meetingIds.map(async (meetingId) => {
        const response = await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(meetingId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 204 || response.status === 404) return meetingId;
        const text = await response.text();
        let data = {};
        try { data = JSON.parse(text); } catch { data = { message: text.replace(/\s+/g, ' ').slice(0, 240) }; }
        const message = data.message || `Zoom API error (${response.status})`;
        throw new Error(
          message.includes('meeting:delete')
            ? 'Добавьте scope meeting:delete:meeting:admin и снова активируйте приложение Zoom.'
            : message,
        );
      }),
    );
    const removed = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
    const failed = results
      .map((result, index) => (result.status === 'rejected' ? { id: meetingIds[index], error: result.reason.message } : null))
      .filter(Boolean);
    res.status(failed.length ? 207 : 200).json({ removed, failed });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Не удалось удалить встречи в Zoom.' });
  }
});

app.get('/api/meetings/:id/invitation', async (req, res) => {
  if (!zoomConfigured()) {
    return res.status(503).json({
      error: 'Zoom не настроен. Заполните ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID и ZOOM_CLIENT_SECRET в .env.',
    });
  }
  try {
    const token = await getAccessToken();
    const response = await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(req.params.id)}/invitation`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await response.text();
    let data = {};
    try { data = JSON.parse(text); } catch { data = { message: text.replace(/\s+/g, ' ').slice(0, 240) }; }
    if (!response.ok) {
      const message = data.message || `Zoom API error (${response.status})`;
      return res.status(response.status === 400 ? 400 : 502).json({
        error: message.includes('meeting:read:invitation')
          ? 'Добавьте scope meeting:read:invitation:admin и снова активируйте приложение Zoom.'
          : message,
      });
    }
    res.json({ invitation: data.invitation || '' });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Не удалось получить приглашение Zoom.' });
  }
});

app.listen(port, () => console.log(`Zoom API server: http://localhost:${port}`));
