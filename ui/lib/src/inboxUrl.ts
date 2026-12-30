export const globalChatId = '~00000000000000000000000000000000';

// Keep the system account's routing identity distinct from the public sender name.
export const inboxDisplayName = (user: { name: string; group?: boolean }): string =>
  !user.group && user.name.toLowerCase() === 'lichess' ? 'LiXiangQi' : user.name;

export const chatPath = (id: string): string =>
  '/inbox/' + (id.startsWith('~') ? 'group/' : '') + encodeURIComponent(id);
