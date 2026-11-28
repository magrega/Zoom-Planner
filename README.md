# Zoom Planner

Календарь для планирования и пакетного создания Zoom-встреч. Секреты Zoom обрабатываются только сервером и не попадают в браузер.

## Запуск

```bash
npm install
copy .env.example .env
# заполните .env значениями из Zoom Marketplace
npm start
```

Откройте http://localhost:5173.

## Подключение Zoom

1. Войдите в [Zoom App Marketplace](https://marketplace.zoom.us/).
2. Нажмите **Develop → Build App → Server-to-Server OAuth**.
3. Заполните название приложения и в разделе **App Credentials** скопируйте `Account ID`, `Client ID`, `Client Secret` в `.env`.
4. На вкладке **Scopes** добавьте как минимум:
   - `meeting:write:meeting:admin` — создание встреч от имени пользователей аккаунта;
   - `meeting:read:list_meetings:admin` — чтение списка встреч;
   - `meeting:update:meeting:admin` — изменение настроек уже созданных встреч.
5. На вкладке **Activation** активируйте приложение. Для аккаунтов с несколькими пользователями также убедитесь, что выбранный организатор имеет лицензию Zoom Meetings.
6. Укажите организатора в `ZOOM_HOST_USER_ID`: email пользователя или `me` для владельца приложения, когда это разрешено вашим аккаунтом.

> Не добавляйте `.env` в Git и не помещайте Client Secret в React-код. Сервер самостоятельно получает короткоживущий access token перед запросом к API.
