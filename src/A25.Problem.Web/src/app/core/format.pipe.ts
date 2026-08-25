import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'dateTime' })
export class DateTimePipe implements PipeTransform {
  transform(ts: number | null | undefined, withTime = true): string {
    if (!ts) return '—';
    const d = new Date(ts);
    const p = (n: number) => String(n).padStart(2, '0');
    const date = `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
    return withTime ? `${date} ${p(d.getHours())}:${p(d.getMinutes())}` : date;
  }
}

@Pipe({ name: 'timeAgo' })
export class TimeAgoPipe implements PipeTransform {
  transform(ts: number | null | undefined): string {
    if (!ts) return '—';
    const diff = Date.now() - ts;
    const mins = Math.round(diff / 60000);
    if (mins < 1) return 'vừa xong';
    if (mins < 60) return `${mins} phút trước`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} giờ trước`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days} ngày trước`;
    return new DateTimePipe().transform(ts, false);
  }
}

@Pipe({ name: 'hoursLeft' })
export class HoursLeftPipe implements PipeTransform {
  transform(hours: number): string {
    if (hours < 0) {
      const late = Math.abs(hours);
      return late >= 24 ? `muộn ${Math.round(late / 24)} ngày` : `muộn ${Math.round(late)} giờ`;
    }
    return hours >= 48 ? `còn ${Math.round(hours / 24)} ngày` : `còn ${Math.round(hours)} giờ`;
  }
}
