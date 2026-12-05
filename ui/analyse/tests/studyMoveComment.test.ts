import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  extractInlineTitles,
  firstCommentBodyPreview,
  formatMoveComment,
  hasCommentBody,
  parseMoveComment,
} from 'lib/notation';
import type { TreeComment, TreeNode } from 'lib/tree/types';

import { CommentForm } from '../src/annotations/commentForm';
import type AnalyseCtrl from '../src/ctrl';
import { StudyPersistence } from '../src/persistence';

test('parseMoveComment leaves legacy comments without [%title ...] intact', () => {
  const legacy = '抛出诱饵，下着可巡河车打车。';
  assert.deepEqual(parseMoveComment(legacy), { title: '', body: legacy });
  assert.equal(formatMoveComment('', legacy), legacy);
  assert.equal(formatMoveComment('', '   keep whitespace   '), '   keep whitespace   ');
});

test('parseMoveComment and formatMoveComment round-trip title-only, comment-only, and combined comments', () => {
  const titleOnly = formatMoveComment('平炮亮车', '');
  assert.equal(titleOnly, '[%title 平炮亮车]');
  assert.deepEqual(parseMoveComment(titleOnly), { title: '平炮亮车', body: '' });

  const combined = formatMoveComment('中局诱饵 [陷阱]', '抛出诱饵，下着可巡河车打车。');
  assert.equal(combined, '[%title 中局诱饵 [陷阱\\]] 抛出诱饵，下着可巡河车打车。');
  assert.deepEqual(parseMoveComment(combined), {
    title: '中局诱饵 [陷阱]',
    body: '抛出诱饵，下着可巡河车打车。',
  });
});

test('extractInlineTitles and hasCommentBody distinguish title-only, comment-only, and combined moves', () => {
  const author = { kind: 'user', id: 'u1', name: 'Author' } as const;
  const titleOnly: TreeComment[] = [{ id: '1', by: author, text: '[%title 平炮亮车]' }];
  const commentOnly: TreeComment[] = [{ id: '2', by: author, text: 'Detailed commentary' }];
  const both: TreeComment[] = [{ id: '3', by: author, text: '[%title Turning point] Detailed commentary' }];

  assert.equal(extractInlineTitles(titleOnly).length, 1);
  assert.equal(extractInlineTitles(titleOnly)[0].title, '平炮亮车');
  assert.equal(hasCommentBody(titleOnly), false);

  assert.equal(extractInlineTitles(commentOnly).length, 0);
  assert.equal(hasCommentBody(commentOnly), true);
  assert.equal(firstCommentBodyPreview(commentOnly), 'Detailed commentary');

  assert.equal(extractInlineTitles(both)[0].title, 'Turning point');
  assert.equal(hasCommentBody(both), true);
  assert.equal(firstCommentBodyPreview(both), 'Detailed commentary');
});

test('CommentForm preserves inline title when updating or clearing comment body and vice versa', () => {
  const sent: { type: string; ch: string; path: string; text: string }[] = [];
  const node = {
    comments: [
      {
        id: 'mine',
        text: '[%title Opening] Initial commentary',
        by: { kind: 'user', id: 'author', name: 'Author' },
      },
    ],
    children: [],
  } as unknown as TreeNode;
  const root = {
    opts: { userId: 'author' },
    path: 'i1i2',
    node,
    userJump: () => {},
    study: {
      data: { chapter: { id: 'ch1' } },
      isWriting: () => true,
      members: { canContribute: () => true },
      currentChapter: () => ({ id: 'ch1' }),
      makeChange: (type: string, data: { ch: string; path: string; text: string }) => {
        sent.push({ type, ...data });
        node.comments = data.text
          ? [{ id: 'mine', text: data.text, by: { kind: 'user', id: 'author', name: 'Author' } }]
          : [];
        return true;
      },
    },
  } as unknown as AnalyseCtrl;

  root.persistence = new StudyPersistence(root, root.study!);
  const form = (root.commentForm = new CommentForm(root));
  form.start('ch1', 'i1i2', node);
  assert.equal(form.text(form.current()!), 'Initial commentary');
  assert.equal(form.titleFor('ch1', 'i1i2', node), 'Opening');

  form.submit('Updated commentary');
  form.flush();
  assert.equal(sent.at(-1)?.text, '[%title Opening] Updated commentary');

  form.clearBody();
  assert.equal(sent.at(-1)?.text, '[%title Opening]');
  assert.equal(form.titleFor('ch1', 'i1i2', node), 'Opening');

  form.submitTitle('ch1', 'i1i2', node, 'Renamed');
  assert.equal(sent.at(-1)?.text, '[%title Renamed]');

  form.submitTitle('ch1', 'i1i2', node, '');
  assert.equal(sent.at(-1)?.text, '');
});

test('CommentForm reads and cleanly updates inline titles from unattributed imported PGN comments', () => {
  const actions: { type: string; data: Record<string, unknown> }[] = [];
  const node = {
    comments: [
      {
        id: 'imported1',
        text: '[%title Cross-River Chariot] Red drives the chariot deep.',
        by: { kind: 'unknown' },
      },
    ],
    children: [],
  } as unknown as TreeNode;
  const root = {
    opts: { userId: 'editor' },
    path: 'a1a2',
    node,
    userJump: () => {},
    study: {
      data: { chapter: { id: 'ch1' } },
      isWriting: () => true,
      members: { canContribute: () => true },
      currentChapter: () => ({ id: 'ch1' }),
      makeChange: (type: string, data: Record<string, unknown>) => {
        actions.push({ type, data });
        return true;
      },
    },
  } as unknown as AnalyseCtrl;

  root.persistence = new StudyPersistence(root, root.study!);
  const form = (root.commentForm = new CommentForm(root));
  assert.equal(form.titleFor('ch1', 'a1a2', node), 'Cross-River Chariot');

  node.comments!.push({
    id: 'mine',
    by: { kind: 'user', id: 'editor', name: 'Editor' },
    text: '[%title My line] My body',
  });
  assert.equal(form.titleFor('ch1', 'a1a2', node, 'imported1'), 'Cross-River Chariot');
  form.submitTitle('ch1', 'a1a2', node, 'Cross-River Attack', 'imported1');
  form.submitTitle('ch1', 'a1a2', node, '', 'mine');
  assert.deepEqual(actions, [
    { type: 'setComment', data: { ch: 'ch1', path: 'a1a2', id: 'imported1', title: 'Cross-River Attack' } },
    { type: 'setComment', data: { ch: 'ch1', path: 'a1a2', id: 'mine', title: '' } },
  ]);
});
