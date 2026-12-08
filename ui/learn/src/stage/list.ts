const asset = (name: string) => site.asset.url(`images/learn/xiangqi/${name}.svg`);

export type LearnerColor = 'red' | 'black';

export interface Level {
  id: number;
  title: string;
  goal: string;
  explanation: string;
  fen: string;
  moves: string[];
  color: LearnerColor;
  notation?: string;
  culture?: string;
  reading?: boolean;
}

interface LevelInput extends Omit<Level, 'id' | 'color' | 'moves'> {
  moves?: string[];
  color?: LearnerColor;
}

export interface Stage {
  id: number;
  key: string;
  code: string;
  title: string;
  subtitle: string;
  image: string;
  intro: string;
  complete: string;
  levels: Level[];
  comingSoon?: boolean;
}

export type StageNoID = Omit<Stage, 'id'>;

export interface Categ {
  key: string;
  name: string;
  description: string;
  stages: Stage[];
}

interface RawCateg extends Omit<Categ, 'stages'> {
  stages: StageNoID[];
}

const START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const kings = '4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1';

const levels = (items: LevelInput[]): Level[] =>
  items.map((item, index) => ({ color: 'red', moves: [], ...item, id: index + 1 }));

const read = (
  title: string,
  goal: string,
  explanation: string,
  fen = START,
  culture?: string,
): LevelInput => ({ title, goal, explanation, fen, culture, reading: true });

const rawCategs: RawCateg[] = [
  {
    key: 'board',
    name: i18n.xiangqiLearn.xiangqiCourseBoardName,
    description: i18n.xiangqiLearn.xiangqiCourseBoardDescription,
    stages: [
      {
        key: 'board-layout',
        code: '学1.1',
        title: i18n.xiangqiLearn.xiangqiCourseBoardLayoutTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseBoardLayoutSubtitle,
        image: asset('board'),
        intro: i18n.xiangqiLearn.xiangqiCourseBoardLayoutIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseBoardLayoutComplete,
        levels: levels([
          read(
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel1Title,
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel1Goal,
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel1Explanation,
          ),
          read(
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel2Title,
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel2Goal,
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel2Explanation,
            '4k4/9/9/9/4p4/4P4/9/9/9/4K4 w - - 0 1',
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel2Culture,
          ),
          read(
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel3Title,
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel3Goal,
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel3Explanation,
            '3aka3/9/9/9/9/4P4/9/9/9/3AKA3 w - - 0 1',
            i18n.xiangqiLearn.xiangqiCourseBoardLayoutLevel3Culture,
          ),
        ]),
      },
    ],
  },
  {
    key: 'pieces',
    name: i18n.xiangqiLearn.xiangqiCoursePiecesName,
    description: i18n.xiangqiLearn.xiangqiCoursePiecesDescription,
    stages: [
      {
        key: 'general',
        code: '学1.2 · 1/7',
        title: i18n.xiangqiLearn.xiangqiCourseGeneralTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseGeneralSubtitle,
        image: asset('general'),
        intro: i18n.xiangqiLearn.xiangqiCourseGeneralIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseGeneralComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseGeneralLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseGeneralLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseGeneralLevel1Explanation,
            fen: '4k4/9/4n4/9/9/9/9/4K4/9/9 w - - 0 1',
            moves: ['e3d3', 'd3d2', 'd2e2', 'e2e3'],
          },
        ]),
      },
      {
        key: 'advisor',
        code: '学1.2 · 2/7',
        title: i18n.xiangqiLearn.xiangqiCourseAdvisorTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseAdvisorSubtitle,
        image: asset('advisor'),
        intro: i18n.xiangqiLearn.xiangqiCourseAdvisorIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseAdvisorComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseAdvisorLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseAdvisorLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseAdvisorLevel1Explanation,
            fen: '4k4/9/9/9/9/4p4/9/9/4A4/3K5 w - - 0 1',
            moves: ['e2f3', 'f3e2', 'e2d3'],
          },
        ]),
      },
      {
        key: 'soldier',
        code: '学1.2 · 3/7',
        title: i18n.xiangqiLearn.xiangqiCourseSoldierTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseSoldierSubtitle,
        image: asset('soldier'),
        intro: i18n.xiangqiLearn.xiangqiCourseSoldierIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseSoldierComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseSoldierLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseSoldierLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseSoldierLevel1Explanation,
            fen: '4k4/9/9/9/9/4P4/9/9/9/5K3 w - - 0 1',
            moves: ['e5e6', 'e6e7', 'e7d7', 'd7c7'],
            culture: i18n.xiangqiLearn.xiangqiCourseSoldierLevel1Culture,
          },
        ]),
      },
      {
        key: 'chariot',
        code: '学1.2 · 4/7',
        title: i18n.xiangqiLearn.xiangqiCourseChariotTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseChariotSubtitle,
        image: asset('chariot'),
        intro: i18n.xiangqiLearn.xiangqiCourseChariotIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseChariotComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseChariotLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseChariotLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseChariotLevel1Explanation,
            fen: '3k5/9/9/9/9/9/9/4R4/9/5K3 w - - 0 1',
            moves: ['e3e8', 'e8b8', 'b8b5'],
          },
        ]),
      },
      {
        key: 'cannon',
        code: '学1.2 · 5/7',
        title: i18n.xiangqiLearn.xiangqiCourseCannonTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseCannonSubtitle,
        image: asset('cannon'),
        intro: i18n.xiangqiLearn.xiangqiCourseCannonIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseCannonComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonLevel1Explanation,
            fen: '4k4/9/9/9/9/9/1C7/9/9/5K3 w - - 0 1',
            moves: ['b4b8', 'b8h8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonLevel2Explanation,
            fen: '4k4/1r7/9/1P7/9/9/1C7/9/9/5K3 w - - 0 1',
            moves: ['b4b9'],
          },
        ]),
      },
      {
        key: 'elephant',
        code: '学1.2 · 6/7',
        title: i18n.xiangqiLearn.xiangqiCourseElephantTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseElephantSubtitle,
        image: asset('elephant'),
        intro: i18n.xiangqiLearn.xiangqiCourseElephantIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseElephantComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseElephantLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseElephantLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseElephantLevel1Explanation,
            fen: '4k4/9/9/9/9/9/9/9/9/2B2K3 w - - 0 1',
            moves: ['c1e3', 'e3g5', 'g5i3'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseElephantLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseElephantLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseElephantLevel2Explanation,
            fen: '4k4/9/9/9/9/9/9/9/3N5/2B2K3 w - - 0 1',
            moves: ['c1a3'],
            culture: i18n.xiangqiLearn.xiangqiCourseElephantLevel2Culture,
          },
        ]),
      },
      {
        key: 'horse',
        code: '学1.2 · 7/7',
        title: i18n.xiangqiLearn.xiangqiCourseHorseTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseHorseSubtitle,
        image: asset('horse'),
        intro: i18n.xiangqiLearn.xiangqiCourseHorseIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseHorseComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseLevel1Explanation,
            fen: '4k4/9/9/9/9/9/9/9/9/1N3K3 w - - 0 1',
            moves: ['b1c3', 'c3e4', 'e4f6'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseLevel2Explanation,
            fen: '4k4/9/9/9/9/9/9/9/1R7/1N3K3 w - - 0 1',
            moves: ['b1d2'],
            culture: i18n.xiangqiLearn.xiangqiCourseHorseLevel2Culture,
          },
        ]),
      },
    ],
  },
  {
    key: 'fundamentals',
    name: i18n.xiangqiLearn.xiangqiCourseFundamentalsName,
    description: i18n.xiangqiLearn.xiangqiCourseFundamentalsDescription,
    stages: [
      {
        key: 'capture-mechanics',
        code: '学1.3',
        title: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsSubtitle,
        image: asset('capture'),
        intro: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel1Explanation,
            fen: '4k4/r8/9/9/9/9/9/9/9/R4K3 w - - 0 1',
            moves: ['a1a9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel2Explanation,
            fen: '4k4/4r4/9/4P4/9/9/4C4/9/9/4K4 w - - 0 1',
            moves: ['e4e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCaptureMechanicsLevel3Explanation,
            fen: '3k5/9/9/p3p4/9/9/9/9/9/R4K3 w - - 0 1',
            moves: ['a1a7', 'a7e7'],
          },
        ]),
      },
      {
        key: 'checkmate-foundations',
        code: '学1.4',
        title: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsSubtitle,
        image: asset('checkmate'),
        intro: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel1Explanation,
            fen: '4k4/3PaP3/4R4/9/9/9/9/9/9/4K4 w - - 0 1',
            moves: ['e8e9'],
            culture: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel1Culture,
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel2Explanation,
            fen: '3k5/R3R4/1N7/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['a9d9'],
            culture: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel2Culture,
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel3Explanation,
            fen: '3aka3/9/9/9/9/4C4/9/C8/9/5K3 w - - 0 1',
            moves: ['a3e3'],
            culture: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel3Culture,
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel4Explanation,
            fen: '4k4/R8/4N4/C8/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['a7e7'],
            culture: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel4Culture,
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel5Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel5Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel5Explanation,
            fen: '2P1k1P2/9/4P4/9/9/9/9/9/9/4RK3 w - - 0 1',
            moves: ['e8e9'],
            culture: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel5Culture,
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel6Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel6Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel6Explanation,
            fen: '2P6/3k5/4P4/3P5/N8/9/9/9/9/5K3 w - - 0 1',
            moves: ['a6b8'],
            culture: i18n.xiangqiLearn.xiangqiCourseCheckmateFoundationsLevel6Culture,
          },
        ]),
      },
    ],
  },
  {
    key: 'rules',
    name: i18n.xiangqiLearn.xiangqiCourseRulesName,
    description: i18n.xiangqiLearn.xiangqiCourseRulesDescription,
    stages: [
      {
        key: 'flying-general',
        code: '学2.1',
        title: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralSubtitle,
        image: asset('flying-general'),
        intro: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel1Explanation,
            fen: '4k4/3PaP3/4R4/9/9/9/9/9/9/4K4 w - - 0 1',
            moves: ['e8e9'],
            culture: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel1Culture,
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel2Explanation,
            fen: '3aka3/9/9/9/9/4C4/9/C8/9/4K4 w - - 0 1',
            moves: ['a3e3'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel3Explanation,
            fen: '2P6/3k5/4P4/3P5/N8/9/9/9/9/5K3 w - - 0 1',
            moves: ['a6b8'],
            culture: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel3Culture,
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel4Explanation,
            fen: '2P1k1P2/9/4P4/9/9/9/9/9/9/4K4 w - - 0 1',
            moves: ['e8e9'],
            culture: i18n.xiangqiLearn.xiangqiCourseFlyingGeneralLevel4Culture,
          },
        ]),
      },
      {
        key: 'notation',
        code: '学2.2',
        title: i18n.xiangqiLearn.xiangqiCourseNotationTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseNotationSubtitle,
        image: asset('notation'),
        intro: i18n.xiangqiLearn.xiangqiCourseNotationIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseNotationComplete,
        levels: levels([
          read(
            i18n.xiangqiLearn.xiangqiCourseNotationLevel1Title,
            i18n.xiangqiLearn.xiangqiCourseNotationLevel1Goal,
            i18n.xiangqiLearn.xiangqiCourseNotationLevel1Explanation,
            START,
          ),
          {
            title: i18n.xiangqiLearn.xiangqiCourseNotationLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseNotationLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseNotationLevel2Explanation,
            notation: 'C8=5',
            fen: '4k4/9/9/9/9/9/1C7/9/9/5K3 w - - 0 1',
            moves: ['b4e4'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseNotationLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseNotationLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseNotationLevel3Explanation,
            notation: 'H7+6',
            fen: '4k4/9/9/9/9/9/9/9/9/2N2K3 w - - 0 1',
            moves: ['c1d3'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseNotationLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseNotationLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseNotationLevel4Explanation,
            notation: 'E3+5',
            fen: '4k4/9/9/9/9/9/9/9/9/5KB2 w - - 0 1',
            moves: ['g1e3'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseNotationLevel5Title,
            goal: i18n.xiangqiLearn.xiangqiCourseNotationLevel5Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseNotationLevel5Explanation,
            notation: '−R+2',
            fen: '4k4/9/9/9/9/9/R8/9/9/R4K3 w - - 0 1',
            moves: ['a1a3'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseNotationLevel6Title,
            goal: i18n.xiangqiLearn.xiangqiCourseNotationLevel6Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseNotationLevel6Explanation,
            notation: 'A4+5 · K5=4',
            fen: '3k5/9/9/9/9/9/9/9/9/4KA3 w - - 0 1',
            moves: ['f1e2', 'e1f1'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseNotationLevel7Title,
            goal: i18n.xiangqiLearn.xiangqiCourseNotationLevel7Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseNotationLevel7Explanation,
            notation: 'h2+3',
            fen: '1n2k4/9/9/9/9/9/9/9/9/5K3 b - - 0 1',
            moves: ['b10c8'],
            color: 'black',
          },
          read(
            i18n.xiangqiLearn.xiangqiCourseNotationLevel8Title,
            i18n.xiangqiLearn.xiangqiCourseNotationLevel8Goal,
            i18n.xiangqiLearn.xiangqiCourseNotationLevel8Explanation,
            START,
            i18n.xiangqiLearn.xiangqiCourseNotationLevel8Culture,
          ),
        ]),
      },
    ],
  },
  {
    key: 'killing-methods',
    name: i18n.xiangqiLearn.xiangqiCourseKillingMethodsName,
    description: i18n.xiangqiLearn.xiangqiCourseKillingMethodsDescription,
    stages: [
      {
        key: 'chariot-kills',
        code: '学3.1',
        title: i18n.xiangqiLearn.xiangqiCourseChariotKillsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseChariotKillsSubtitle,
        image: asset('chariot'),
        intro: i18n.xiangqiLearn.xiangqiCourseChariotKillsIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseChariotKillsComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel1Explanation,
            fen: '3k5/R3R4/1N7/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['a9d9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel2Explanation,
            fen: '4k4/3PaP3/4R4/9/9/9/9/9/9/4K4 w - - 0 1',
            moves: ['e8e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel3Explanation,
            fen: '3k5/R3R4/1N7/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['a9d9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseChariotKillsLevel4Explanation,
            fen: '4k4/3PaP3/4R4/9/9/9/9/9/9/4K4 w - - 0 1',
            moves: ['e8e9'],
          },
        ]),
      },
      {
        key: 'horse-kills',
        code: '学3.2',
        title: i18n.xiangqiLearn.xiangqiCourseHorseKillsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseHorseKillsSubtitle,
        image: asset('horse'),
        intro: i18n.xiangqiLearn.xiangqiCourseHorseKillsIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseHorseKillsComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel1Explanation,
            fen: '2P1k1P2/9/4P4/9/2N6/9/9/9/9/5K3 w - - 0 1',
            moves: ['c6d8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel2Explanation,
            fen: '2P6/3k5/4P4/3P5/N8/9/9/9/9/5K3 w - - 0 1',
            moves: ['a6b8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel3Explanation,
            fen: '2P1k1P2/9/4P4/9/2N6/9/9/9/9/5K3 w - - 0 1',
            moves: ['c6d8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel4Explanation,
            fen: '4k4/4aP3/2N1R4/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['e8e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel5Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel5Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel5Explanation,
            fen: '2P1k1P2/4a4/4R4/3N5/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['e8e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel6Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel6Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel6Explanation,
            fen: '2P1k1P2/9/4P4/9/2N6/9/9/9/9/5K3 w - - 0 1',
            moves: ['c6d8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel7Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel7Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel7Explanation,
            fen: '4k4/4N4/4R4/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['e9c8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel8Title,
            goal: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel8Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseHorseKillsLevel8Explanation,
            fen: '4k4/4a4/2N1R1N2/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['e8e9'],
          },
        ]),
      },
      {
        key: 'cannon-kills',
        code: '学3.3',
        title: i18n.xiangqiLearn.xiangqiCourseCannonKillsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseCannonKillsSubtitle,
        image: asset('cannon'),
        intro: i18n.xiangqiLearn.xiangqiCourseCannonKillsIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseCannonKillsComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel1Explanation,
            fen: '3aka3/9/9/9/9/4C4/9/C8/9/5K3 w - - 0 1',
            moves: ['a3e3'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel2Explanation,
            fen: '3aka3/9/4C4/9/9/9/9/C8/9/5K3 w - - 0 1',
            moves: ['a3e3'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel3Explanation,
            fen: '2P1k1P2/4N4/2N5C/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['i8e8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel4Explanation,
            fen: '3aka3/R8/2N6/9/4C4/9/9/9/9/5K3 w - - 0 1',
            moves: ['a9e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel5Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel5Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel5Explanation,
            fen: '4k4/R8/4N4/C8/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['a7e7'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel6Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel6Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel6Explanation,
            fen: '3aka3/R8/2N6/9/2C1C4/9/9/9/9/5K3 w - - 0 1',
            moves: ['a9e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel7Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel7Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel7Explanation,
            fen: '2P1k1P2/4N4/2N5C/9/9/9/9/9/9/5K3 w - - 0 1',
            moves: ['i8e8'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel8Title,
            goal: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel8Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseCannonKillsLevel8Explanation,
            fen: '3aka3/9/9/9/9/4C4/9/C8/9/5K3 w - - 0 1',
            moves: ['a3e3'],
          },
        ]),
      },
      {
        key: 'soldier-kills',
        code: '学3.4',
        title: i18n.xiangqiLearn.xiangqiCourseSoldierKillsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseSoldierKillsSubtitle,
        image: asset('soldier'),
        intro: i18n.xiangqiLearn.xiangqiCourseSoldierKillsIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseSoldierKillsComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel1Explanation,
            fen: '4k4/3P1P3/9/9/9/9/9/9/9/3R1K3 w - - 0 1',
            moves: ['d9e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel2Explanation,
            fen: '4k4/5P3/4P4/9/9/9/9/9/5K3/3RR4 w - - 0 1',
            moves: ['e8e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel3Explanation,
            fen: '2P1k1P2/9/4P4/9/9/9/9/9/9/4RK3 w - - 0 1',
            moves: ['e8e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseSoldierKillsLevel4Explanation,
            fen: '2P1k1P2/9/4P4/9/9/9/9/9/9/4K4 w - - 0 1',
            moves: ['e8e9'],
          },
        ]),
      },
      {
        key: 'general-kills',
        code: '学3.5',
        title: i18n.xiangqiLearn.xiangqiCourseGeneralKillsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseGeneralKillsSubtitle,
        image: asset('general'),
        intro: i18n.xiangqiLearn.xiangqiCourseGeneralKillsIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseGeneralKillsComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseGeneralKillsLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseGeneralKillsLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseGeneralKillsLevel1Explanation,
            fen: '4k4/3PaP3/4R4/9/9/9/9/9/9/4K4 w - - 0 1',
            moves: ['e8e9'],
            culture: i18n.xiangqiLearn.xiangqiCourseGeneralKillsLevel1Culture,
          },
        ]),
      },
    ],
  },
  {
    key: 'tactics',
    name: i18n.xiangqiLearn.xiangqiCourseTacticsName,
    description: i18n.xiangqiLearn.xiangqiCourseTacticsDescription,
    stages: [
      {
        key: 'material-gain',
        code: '业1.1',
        title: i18n.xiangqiLearn.xiangqiCourseMaterialGainTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseMaterialGainSubtitle,
        image: asset('abacus'),
        intro: i18n.xiangqiLearn.xiangqiCourseMaterialGainIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseMaterialGainComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel1Explanation,
            fen: '4k4/9/9/9/9/9/9/2n6/9/R4K3 w - - 0 1',
            moves: ['a1c1'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel2Explanation,
            fen: '4k4/4n4/9/9/9/9/9/9/9/R4K3 w - - 0 1',
            moves: ['a1e1'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel3Explanation,
            fen: '3kr4/9/9/9/9/9/9/9/9/R4K3 w - - 0 1',
            moves: ['a1a10'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel4Title,
            goal: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel4Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseMaterialGainLevel4Explanation,
            fen: '4k4/5r3/9/9/2N6/9/9/9/9/3K5 w - - 0 1',
            moves: ['c6d8'],
          },
        ]),
      },
      {
        key: 'exchanges',
        code: '业1.2',
        title: i18n.xiangqiLearn.xiangqiCourseExchangesTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCourseExchangesSubtitle,
        image: asset('exchange'),
        intro: i18n.xiangqiLearn.xiangqiCourseExchangesIntro,
        complete: i18n.xiangqiLearn.xiangqiCourseExchangesComplete,
        levels: levels([
          {
            title: i18n.xiangqiLearn.xiangqiCourseExchangesLevel1Title,
            goal: i18n.xiangqiLearn.xiangqiCourseExchangesLevel1Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseExchangesLevel1Explanation,
            fen: '4k4/9/9/9/9/9/4c4/4r4/9/R4K3 w - - 0 1',
            moves: ['a1e1'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseExchangesLevel2Title,
            goal: i18n.xiangqiLearn.xiangqiCourseExchangesLevel2Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseExchangesLevel2Explanation,
            fen: '4k4/4a4/9/9/9/9/4R4/9/9/4K4 w - - 0 1',
            moves: ['e4e9'],
          },
          {
            title: i18n.xiangqiLearn.xiangqiCourseExchangesLevel3Title,
            goal: i18n.xiangqiLearn.xiangqiCourseExchangesLevel3Goal,
            explanation: i18n.xiangqiLearn.xiangqiCourseExchangesLevel3Explanation,
            fen: '4k4/9/9/9/9/9/4c4/9/4R4/4K4 w - - 0 1',
            moves: ['e2e4'],
          },
        ]),
      },
      {
        key: 'practice-tactics',
        code: '业1.3',
        title: i18n.xiangqiLearn.xiangqiCoursePracticeTacticsTitle,
        subtitle: i18n.xiangqiLearn.xiangqiCoursePracticeTacticsSubtitle,
        image: asset('scroll'),
        intro: i18n.xiangqiLearn.xiangqiCoursePracticeTacticsIntro,
        complete: i18n.xiangqiLearn.xiangqiCoursePracticeTacticsComplete,
        levels: levels([
          read(
            i18n.xiangqiLearn.xiangqiCoursePracticeTacticsLevel1Title,
            i18n.xiangqiLearn.xiangqiCoursePracticeTacticsLevel1Goal,
            i18n.xiangqiLearn.xiangqiCoursePracticeTacticsLevel1Explanation,
            START,
            i18n.xiangqiLearn.xiangqiCoursePracticeTacticsLevel1Culture,
          ),
        ]),
      },
    ],
  },
  {
    key: 'road-ahead',
    name: i18n.xiangqiLearn.xiangqiCourseRoadAheadName,
    description: i18n.xiangqiLearn.xiangqiCourseRoadAheadDescription,
    stages: [
      ['业2', i18n.xiangqiLearn.xiangqiCourseComing2Title, i18n.xiangqiLearn.xiangqiCourseComing2Subtitle],
      ['业3', i18n.xiangqiLearn.xiangqiCourseComing3Title, i18n.xiangqiLearn.xiangqiCourseComing3Subtitle],
      ['业4', i18n.xiangqiLearn.xiangqiCourseComing4Title, i18n.xiangqiLearn.xiangqiCourseComing4Subtitle],
      ['业5', i18n.xiangqiLearn.xiangqiCourseComing5Title, i18n.xiangqiLearn.xiangqiCourseComing5Subtitle],
      ['业6', i18n.xiangqiLearn.xiangqiCourseComing6Title, i18n.xiangqiLearn.xiangqiCourseComing6Subtitle],
      ['业7', i18n.xiangqiLearn.xiangqiCourseComing7Title, i18n.xiangqiLearn.xiangqiCourseComing7Subtitle],
      ['业8', i18n.xiangqiLearn.xiangqiCourseComing8Title, i18n.xiangqiLearn.xiangqiCourseComing8Subtitle],
    ].map(([code, title, subtitle]) => ({
      key: `coming-${code}`,
      code,
      title,
      subtitle,
      image: asset('mountain'),
      intro: subtitle,
      complete: '',
      levels: [],
      comingSoon: true,
    })),
  },
];

let stageId = 1;
export const categs: Categ[] = rawCategs.map(category => ({
  ...category,
  stages: category.stages.map(stage => ({ ...stage, id: stageId++ })),
}));

export const list: Stage[] = categs.flatMap(category => category.stages);
export const availableStages = list.filter(stage => !stage.comingSoon);
export const byId: Record<number, Stage> = Object.fromEntries(list.map(stage => [stage.id, stage]));
export const byKey: Record<string, Stage> = Object.fromEntries(list.map(stage => [stage.key, stage]));

export function stageIdToCategId(id: number): number | undefined {
  const found = categs.findIndex(category => category.stages.some(stage => stage.id === id));
  return found >= 0 ? found : undefined;
}

export const totalInteractiveLevels = availableStages.reduce((sum, stage) => sum + stage.levels.length, 0);
export { START as XIANGQI_START_FEN, kings as GENERALS_ONLY_FEN };
