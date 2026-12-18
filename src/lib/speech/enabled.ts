// D8: student voice capture (exam recording, voice baseline, practice mic) is off until the owner turns it on,
// after the legal review D7 requires. NEXT_PUBLIC_ is read at build time by the browser code.
export const voiceEnabled = () => process.env.NEXT_PUBLIC_VOICE_ENABLED === "on";
