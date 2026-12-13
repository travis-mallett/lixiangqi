import { h, type VNode } from 'snabbdom';

import { licon } from 'lib/licon';
import { parseMoveComment } from 'lib/notation';
import { richHTML } from 'lib/richText';
import { bind, confirm } from 'lib/view';

import type AnalyseCtrl from '../ctrl';
import { nodeFullName } from '../view/util';

export type Author = import('lib/game/xiangqiNotation').CommentAuthor;
export type AuthorObj = Extract<Author, { kind: 'user' }>;

export const isAuthorObj = (author: Author): author is AuthorObj => author.kind === 'user';

export const authorText = (author: Author): string => {
  switch (author.kind) {
    case 'user':
    case 'external':
      return author.name;
    case 'site':
      return 'LiXiangQi';
    case 'unknown':
      return i18n.site.anonymous;
  }
};

function authorDom(author: Author): string | VNode {
  return author.kind === 'user'
    ? h('span.user-link.ulpt', { attrs: { 'data-href': '/@/' + author.id } }, author.name)
    : authorText(author);
}

export function currentComments(ctrl: AnalyseCtrl, includingMine: boolean): VNode | undefined {
  const node = ctrl.node;
  const comments = node.comments;
  if (!comments?.length) return;
  const persistence = ctrl.persistence;
  const scopeId = persistence.scopeId();
  const path = ctrl.path;
  const canWrite = persistence.canWrite();
  const commentForm = ctrl.commentForm;

  const rendered = comments
    .map(comment => {
      const by: Author = comment.by;
      const isMine = persistence.isMyComment(comment);
      if (!includingMine && isMine) return;
      const { body } = parseMoveComment(comment.text);
      if (!body.trim()) return;
      return h('div.study__comment.' + comment.id, [
        canWrite && commentForm
          ? h('a.edit', {
              attrs: { 'data-icon': licon.Trash, title: i18n.site.delete },
              hook: bind('click', async () => {
                if (
                  (await confirm(i18n.site.studyDeleteAuthorComment(authorText(by)))) &&
                  ctrl.tree.pathExists(path) &&
                  ctrl.tree.nodeAtPath(path) === node
                ) {
                  commentForm.delete(scopeId, path, comment.id);
                  ctrl.redraw();
                }
              }),
            })
          : null,
        authorDom(by),
        ...(node.notation ? [' on ', h('span.node', nodeFullName(node))] : []),
        ': ',
        h('div.text', { hook: richHTML(body) }),
      ]);
    })
    .filter((v): v is VNode => !!v);
  if (!rendered.length) return;
  return h('div.study__comments-other', { key: `${scopeId}:${path}` }, rendered);
}
