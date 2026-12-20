PRAGMA foreign_keys=ON;
PRAGMA user_version=2;
CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE reading(name TEXT PRIMARY KEY,markdown TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE topics(
    key TEXT PRIMARY KEY,ordinal INTEGER NOT NULL UNIQUE,label TEXT NOT NULL,
    introduction TEXT NOT NULL,available INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE maps(
    number INTEGER PRIMARY KEY,title TEXT NOT NULL UNIQUE,lesson TEXT,
    focus TEXT REFERENCES topics,kind TEXT NOT NULL CHECK(kind IN ('lesson','contrast','mix','choice')),
    introduction TEXT,first_no INTEGER NOT NULL UNIQUE,last_no INTEGER NOT NULL UNIQUE,
    CHECK(last_no=first_no+44)
);
CREATE TABLE items(
    no INTEGER PRIMARY KEY,map INTEGER NOT NULL REFERENCES maps,stone INTEGER NOT NULL CHECK(stone BETWEEN 1 AND 15),
    slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 3),puzzle_id TEXT NOT NULL UNIQUE,
    source_game TEXT NOT NULL UNIQUE,revision TEXT NOT NULL,topic TEXT REFERENCES topics,
    purpose TEXT NOT NULL CHECK(purpose IN ('focus','return','contrast','mix','choice')),
    mode TEXT NOT NULL CHECK(mode IN ('model','piece','verbal','practice','recall','open','opening')),
    objective TEXT NOT NULL CHECK(objective IN ('mate','tactic')),
    outcome TEXT NOT NULL CHECK(outcome IN ('checkmate','stalemate','tactic')),
    solution_count INTEGER NOT NULL,choice_turn INTEGER,
    moves INTEGER NOT NULL,main_line TEXT NOT NULL,display_fen TEXT NOT NULL UNIQUE,
    reply_counts TEXT NOT NULL,solver_pieces TEXT NOT NULL,changes_of_piece INTEGER NOT NULL,
    baseline TEXT NOT NULL CHECK(baseline IN ('kill','tactic','mix')),retained_percent INTEGER NOT NULL,
    win_bp INTEGER NOT NULL,loss_bp INTEGER NOT NULL,provisional_win_bp INTEGER NOT NULL,
    provisional_loss_bp INTEGER NOT NULL,UNIQUE(map,stone,slot),
    CHECK((map BETWEEN 1 AND 139 AND solution_count=1 AND choice_turn IS NULL AND purpose!='choice')
       OR (map BETWEEN 140 AND 150 AND solution_count=2 AND choice_turn IS NOT NULL AND choice_turn BETWEEN 1 AND moves AND purpose='choice' AND outcome='checkmate')),
    CHECK(no=(map-1)*45+(stone-1)*3+slot),
    CHECK((retained_percent=0)=(mode IN ('model','opening')))
);
CREATE TABLE puzzles(
    no INTEGER PRIMARY KEY REFERENCES items,payload TEXT NOT NULL CHECK(json_valid(payload)),
    CHECK(json_array_length(payload,'$.puzzle.playback.solutions') IS NOT NULL AND
        json_array_length(payload,'$.puzzle.playback.solutions')=CASE WHEN no<=6255 THEN 1 ELSE 2 END)
);
CREATE TABLE turns(
    no INTEGER NOT NULL REFERENCES items,after_moves TEXT NOT NULL,solver_turn INTEGER NOT NULL,
    mark TEXT NOT NULL CHECK(mark IN ('arrowStar','piece','none')),
    marks TEXT NOT NULL,stars TEXT NOT NULL,message TEXT,
    reveal_marks TEXT NOT NULL,reveal_stars TEXT NOT NULL,reveal_message TEXT NOT NULL,
    PRIMARY KEY(no,after_moves),
    CHECK(json_type(marks)='array' AND json_type(stars)='array'),
    CHECK(json_array_length(reveal_marks) BETWEEN 1 AND 2 AND json_array_length(reveal_stars) BETWEEN 1 AND 2),
    CHECK((mark='none' AND json_array_length(marks)=0 AND json_array_length(stars)=0)
        OR (mark='piece' AND json_array_length(marks) BETWEEN 1 AND 2 AND json_array_length(stars)=0)
        OR (mark='arrowStar' AND marks=reveal_marks AND stars=reveal_stars))
) WITHOUT ROWID;
CREATE TABLE endings(
    no INTEGER NOT NULL REFERENCES items,branch INTEGER NOT NULL CHECK(branch=0 OR (branch=1 AND no>6255)),line TEXT NOT NULL,
    outcome TEXT NOT NULL,feedback TEXT,PRIMARY KEY(no,branch),UNIQUE(no,line)
) WITHOUT ROWID;
CREATE TABLE alternative_states(
    no INTEGER NOT NULL,branch INTEGER NOT NULL CHECK(branch>0),states TEXT NOT NULL,labels TEXT NOT NULL,
    PRIMARY KEY(no,branch),FOREIGN KEY(no,branch) REFERENCES endings
) WITHOUT ROWID;
CREATE INDEX by_topic ON items(topic,no);
CREATE VIEW stones AS SELECT map,stone,min(no) first_no,max(no) last_no,count(*) puzzles,
    sum(moves) solver_moves FROM items GROUP BY map,stone;
CREATE VIEW route AS SELECT i.*,t.mark,t.marks,t.stars,t.message FROM items i
    JOIN turns t USING(no) WHERE t.after_moves='';
-- One read returns the web / Dart puzzle payload and its fully resolved lesson as two JSON strings.
CREATE VIEW player AS SELECT i.map,i.stone,i.slot,i.no,i.puzzle_id,p.payload,
    json_object('version',2,'no',i.no,'map',i.map,'stone',i.stone,'slot',i.slot,
        'id',i.puzzle_id,'revision',i.revision,'mode',i.mode,'solutions',i.solution_count,'choiceTurn',i.choice_turn,
        'rating',json_object('baseline',i.baseline,'percent',i.retained_percent,
            'winBP',i.win_bp,'lossBP',i.loss_bp,'provisionalWinBP',i.provisional_win_bp,
            'provisionalLossBP',i.provisional_loss_bp),
        'turns',(SELECT json_group_object(after_moves,json_object(
            'mark',mark,'marks',json(marks),'stars',json(stars),'text',message,
            'help',json_object('marks',json(reveal_marks),'stars',json(reveal_stars),'text',reveal_message)))
            FROM turns WHERE no=i.no),
        'feedback',(SELECT json_group_object(line,feedback) FROM endings WHERE no=i.no)
    ) lesson FROM items i JOIN puzzles p USING(no);
