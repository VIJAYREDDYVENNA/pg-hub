import { createFormatters } from '@hostelhub/shared/format';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

export const {
  money, number, date, shortDate, dateTime, fromNow, today, isoDate, addDays, label, percent, whatsappLink, telLink,
} = createFormatters(dayjs);

export { placeLine } from '@hostelhub/shared/format';
