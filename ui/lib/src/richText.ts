// no side effects allowed due to re-export by index.ts

// Rich Text helper functions
// Refactored for https://github.com/lichess-org/lila/issues/7342 request
import type { Hooks, VNode } from 'snabbdom';

import { escapeHtml } from './common';
import { hanCharacters, usernameMentionPattern, userProfilePath } from './username';

// from https://github.com/bryanwoods/autolink-js/blob/master/autolink.js

/* oxlint-disable no-inferrable-types */
// Our TS config require explicit type annotation on exported code due to `isolatedDeclarations` flag.
export const linkRegex: RegExp = new RegExp(
  String.raw`(^|[\s\n\(]|<[A-Za-z]*\/?>)((?:(?:https?|ftp):\/\/|lichess\.org)[\-A-Z0-9${hanCharacters}+\u0026\u2019@#\/%?=()~_|!:,.;*$']*[\-A-Z0-9${hanCharacters}+\u0026@#\/%=~()_|';*$][\-A-Z0-9${hanCharacters}+\u0026@#\/%=~(_|])`,
  'giu',
);
export const newLineRegex: RegExp = /\n/g;
export const userPattern: RegExp = usernameMentionPattern;
// Recognize numbered labels from the move list, without interpreting the position.
const piece = '[kaehrcpm]';
const wxf = `(?:${piece}[1-9]|[+-]${piece}|[1-5][1-9])[+=-][1-9]`;
const hanPiece = '[帅帥将將仕士相象马馬车車炮砲兵卒旗]';
const numeral = '[一二三四五六七八九1-9１-９]';
const chinese = `(?:${hanPiece}${numeral}|(?:[前中后後]|${numeral})${hanPiece})[进進退平]${numeral}`;
export const movePattern: RegExp = new RegExp(
  String.raw`\b(\d+)(\.{3}|\.)\s*(?:${wxf}|${chinese})(?![\w０-９])`,
  'gi',
);
/* oxlint-enable no-inferrable-types */

// Cheap check before rendering a mention, link, board reference or numbered move.
export const isMoreThanText = (str: string): boolean =>
  str.includes('@') || /(\n|(#|\.)\w{2,}|(board|game) \d|\d\.)/i.test(str);

const linkHtml = (href: string, content: string, cls = ''): string =>
  `<a${cls ? ' class="' + cls + '"' : ''} target="_blank" rel="nofollow noreferrer" href="${href}">${content}</a>`;

export function toLink(url: string): string {
  if (!url.match(/^[A-Za-z]+:\/\//)) url = 'https://' + url;
  return linkHtml(url, url.replace(/https?:\/\//, ''));
}

export const autolink = (str: string, callback: (str: string) => string): string =>
  str.replace(linkRegex, (_, space, url) => space + callback(url));

export const innerHTML = <A>(a: A, toHtml: (a: A) => string): Hooks => ({
  insert(vnode: VNode) {
    (vnode.elm as HTMLElement).innerHTML = toHtml(a);
    vnode.data!.cachedA = a;
  },
  postpatch(old: VNode, vnode: VNode) {
    if (old.data!.cachedA !== a) (vnode.elm as HTMLElement).innerHTML = toHtml(a);
    vnode.data!.cachedA = a;
  },
});

export function linkReplace(href: string, body?: string, expandable = true): string {
  if (href.includes('&quot;')) return href;
  return linkHtml(
    href.startsWith('/') || href.includes('://') ? href : '//' + href,
    body ? body : href,
    expandable ? '' : 'text',
  );
}

export const userLinkReplace = (_: string, prefix: string, user: string): string =>
  prefix + linkHtml(userProfilePath(user), '@' + user, 'ulpt');

export const expandMentions = (html: string): string => html.replace(userPattern, userLinkReplace);

export function enrichText(text: string, allowNewlines = true): string {
  let html = autolink(escapeHtml(text), toLink);
  if (allowNewlines) html = html.replace(newLineRegex, '<br>');
  return html;
}

export function richHTML(text: string, newLines = true): Hooks {
  return innerHTML(text, t => enrichText(t, newLines));
}

const linkPattern = /\b\b(?:https?:\/\/)?(lichess\.org\/[-–—\w+&'@#\/%?=()~|!:,.;*$]+[\w+&@#\/%=~|])/gi;
const pawnDropPattern = /^[a-h][2-7]$/;
const boardPattern = /\b(?:board|game)\s(\d+)/gi;

function moveReplacer(match: string, turn: number, dots: string) {
  if (turn < 1 || turn > 200) return match;
  const ply = turn * 2 - (dots.length > 1 ? 0 : 1);
  return '<a class="jump" data-ply="' + ply + '">' + match + '</a>';
}
function boardReplacer(match: string, board: number) {
  if (board < 1 || board > 100) return match;
  return '<a data-board="' + board + '">' + match + '</a>';
}

const addPlies = (html: string) => html.replace(movePattern, moveReplacer);
const addBoards = (html: string) => html.replace(boardPattern, boardReplacer);

const userLinkReplacePawn = (orig: string, prefix: string, user: string) =>
  user.match(pawnDropPattern) ? orig : userLinkReplace(orig, prefix, user);

export interface EnhanceOpts {
  plies?: boolean;
  boards?: boolean;
}

export function enhance(text: string, opts?: EnhanceOpts): string {
  const escaped = escapeHtml(text);
  const linked = escaped.replace(userPattern, userLinkReplacePawn).replace(linkPattern, linkReplace);
  const plied = opts?.plies && linked === escaped ? addPlies(linked) : linked;
  return opts?.boards && linked === escaped ? addBoards(plied) : plied;
}
