import type { Result } from './results';
export function speechEvidence(results:(Result|undefined)[],expected:number,simulation:boolean): {
 expected:number;tried:number;complete:boolean;mode:string;firstAttemptCorrect:number;realVoiceFirstAttemptCorrect:number;realVoiceTried:number;finalCorrect:number;retries:number;overrides:number;alternateOnly:number;recognitionErrors:number;engines:Record<string,number>;latencySamples:number;medianMs:number|null;p90Ms:number|null;
};