import s1V01 from '../../backend/docs/S1_v0.1_전략_로직.md?raw'
import s2V01V03 from '../../backend/docs/S2_v0.1-v0.3_전략_로직.md?raw'
import s3V01V04 from '../../backend/docs/S3_v0.1-v0.4_전략_로직.md?raw'
import s4V01V02 from '../../backend/docs/S4_v0.1-v0.2_전략_로직.md?raw'
import s5V02V03 from '../../backend/docs/S5_v0.2-v0.3_전략_로직.md?raw'
import s5V04 from '../../backend/docs/S5_v0.4_전략_로직.md?raw'
import s5V05V08 from '../../backend/docs/S5_v0.5_무재진입_전략_로직.md?raw'
import s5V09 from '../../backend/docs/S5_v0.9_행사가10포인트_전략_로직.md?raw'
import s6V01 from '../../backend/docs/S6_v0.1_VIX_RV_PUT_전략_로직.md?raw'
import s6V02 from '../../backend/docs/S6_v0.2_VIX_MA5_상승추세_비교_로직.md?raw'
import s6V03 from '../../backend/docs/S6_v0.3_변동성레짐_RV60_연구결과.md?raw'
import s7V01 from '../../backend/docs/S7_v0.1_듀얼슬리브_전략_로직.md?raw'
import s5V10 from '../../backend/docs/S5_v1.0_분할바스켓_무손절_2배전량_로직.md?raw'

interface BundledLogicDocument {
  name: string
  content: string
}

const DOCUMENTS: Record<string, BundledLogicDocument> = {
  'S1-v0.1': {
    name: 'S1_v0.1_전략_로직.md',
    content: s1V01,
  },
  'S2-v0.1': {
    name: 'S2_v0.1-v0.3_전략_로직.md',
    content: s2V01V03,
  },
  'S2-v0.2': {
    name: 'S2_v0.1-v0.3_전략_로직.md',
    content: s2V01V03,
  },
  'S2-v0.3': {
    name: 'S2_v0.1-v0.3_전략_로직.md',
    content: s2V01V03,
  },
  'S3-v0.1': {
    name: 'S3_v0.1-v0.4_전략_로직.md',
    content: s3V01V04,
  },
  'S3-v0.2': {
    name: 'S3_v0.1-v0.4_전략_로직.md',
    content: s3V01V04,
  },
  'S3-v0.3': {
    name: 'S3_v0.1-v0.4_전략_로직.md',
    content: s3V01V04,
  },
  'S3-v0.4': {
    name: 'S3_v0.1-v0.4_전략_로직.md',
    content: s3V01V04,
  },
  'S4-v0.1': {
    name: 'S4_v0.1-v0.2_전략_로직.md',
    content: s4V01V02,
  },
  'S4-v0.2': {
    name: 'S4_v0.1-v0.2_전략_로직.md',
    content: s4V01V02,
  },
  'S5-v0.2': {
    name: 'S5_v0.2-v0.3_전략_로직.md',
    content: s5V02V03,
  },
  'S5-v0.3-EARLY': {
    name: 'S5_v0.2-v0.3_전략_로직.md',
    content: s5V02V03,
  },
  'S5-v0.3-LATE': {
    name: 'S5_v0.2-v0.3_전략_로직.md',
    content: s5V02V03,
  },
  'S5-v0.4-EV': {
    name: 'S5_v0.4_전략_로직.md',
    content: s5V04,
  },
  'S5-v0.4-STAGED': {
    name: 'S5_v0.4_전략_로직.md',
    content: s5V04,
  },
  'S5-v0.5': {
    name: 'S5_v0.5_무재진입_전략_로직.md',
    content: s5V05V08,
  },
  'S5-v0.6-10X': {
    name: 'S5_v0.5_무재진입_전략_로직.md',
    content: s5V05V08,
  },
  'S5-v0.7-04BIN-EV': {
    name: 'S5_v0.5_무재진입_전략_로직.md',
    content: s5V05V08,
  },
  'S5-v0.7-04BIN-10X': {
    name: 'S5_v0.5_무재진입_전략_로직.md',
    content: s5V05V08,
  },
  'S5-v0.8-STEP10-10X': {
    name: 'S5_v0.5_무재진입_전략_로직.md',
    content: s5V05V08,
  },
  'S5-v0.9-STRIKE10-10X': {
    name: 'S5_v0.9_행사가10포인트_전략_로직.md',
    content: s5V09,
  },
  'S6-v0.1': {
    name: 'S6_v0.1_VIX_RV_PUT_전략_로직.md',
    content: s6V01,
  },
  'S6-v0.2': {
    name: 'S6_v0.2_VIX_MA5_상승추세_비교_로직.md',
    content: s6V02,
  },
  'S6-v0.3': {
    name: 'S6_v0.3_변동성레짐_RV60_연구결과.md',
    content: s6V03,
  },
  'S7-v0.1': {
    name: 'S7_v0.1_듀얼슬리브_전략_로직.md',
    content: s7V01,
  },
  'S7-v0.2': {
    name: 'S7_v0.1_듀얼슬리브_전략_로직.md',
    content: s7V01,
  },
  'S7-v0.3': {
    name: 'S7_v0.1_듀얼슬리브_전략_로직.md',
    content: s7V01,
  },
  'S7-v0.4': {
    name: 'S7_v0.1_듀얼슬리브_전략_로직.md',
    content: s7V01,
  },
  'S5-v1.0': {
    name: 'S5_v1.0_분할바스켓_무손절_2배전량_로직.md',
    content: s5V10,
  },
  'S5-v1.1': {
    name: 'S5_v1.0_분할바스켓_무손절_2배전량_로직.md',
    content: s5V10,
  },
}

export function bundledStrategyLogicDocument(
  strategy: string,
): BundledLogicDocument | null {
  return DOCUMENTS[strategy] ?? null
}
