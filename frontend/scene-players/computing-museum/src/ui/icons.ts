import type { BadgeIcon } from '../world/layout';

/** 六个展区徽章使用的手绘线稿图标（内联 SVG） */
export function badgeIconSvg(kind: BadgeIcon, size = 28): string {
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">`;
  let body = '';
  switch (kind) {
    case 'abacus':
      body = `
        <rect x="3" y="5" width="18" height="14" rx="1.2" />
        <path d="M8 5v14M12 5v14M16 5v14" />
        <path d="M3 11h18" />
        <circle cx="8" cy="8" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="12" cy="8" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="8" cy="14.5" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="12" cy="14.5" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="16" cy="14.5" r="0.9" fill="currentColor" stroke="none" />`;
      break;
    case 'tube':
      body = `
        <path d="M9 2h6v9a3 3 0 0 1-6 0V2Z" />
        <path d="M12 14v5M9 21h6" />
        <path d="M10 6v4M14 6v4" />
        <path d="M11 3.2v2.2" />
        <path d="M6.5 8.5h1.2M16.3 8.5h1.2" />`;
      break;
    case 'chip':
      body = `
        <rect x="7" y="7" width="10" height="10" rx="1" />
        <rect x="10" y="10" width="4" height="4" rx="0.4" />
        <path d="M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3" />`;
      break;
    case 'pc':
      body = `
        <rect x="3" y="4" width="18" height="11" rx="1.2" />
        <path d="M10 15v3M14 19h-4M8 21h8" />
        <path d="M6 7.5h6M6 10h4" />`;
      break;
    case 'network':
      body = `
        <circle cx="5" cy="6" r="2" />
        <circle cx="19" cy="7" r="2" />
        <circle cx="12" cy="18" r="2" />
        <circle cx="12" cy="11" r="2" />
        <path d="M6.6 7.2 10.5 10M17.6 8.1 13.5 10.3M11 12.8v3.2M7 7l4 9M17 8.5l-4 7.5" />`;
      break;
    case 'brain':
      body = `
        <circle cx="6" cy="7" r="1.6" />
        <circle cx="6" cy="15" r="1.6" />
        <circle cx="11" cy="5" r="1.6" />
        <circle cx="11" cy="12" r="1.6" />
        <circle cx="11" cy="19" r="1.6" />
        <circle cx="17" cy="8" r="1.6" />
        <circle cx="17" cy="16" r="1.6" />
        <path d="M7.2 8.2 9.8 11M7.2 13.8 9.8 12.6M12.4 5.9l3.4 1.6M12.5 8.2l-0.2 2.2M12.5 13.5l3.2 1.7M11 13.4v4M12.4 18.3l3.2-1.4M11 11.4 9.9 16" />`;
      break;
  }
  return open + body + '</svg>';
}

export const ZONE_ICON_LABEL: Record<BadgeIcon, string> = {
  abacus: '算珠',
  tube: '电子管',
  chip: '芯片',
  pc: '个人电脑',
  network: '网络',
  brain: '神经网络',
};
