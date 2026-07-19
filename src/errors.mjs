export class ThemeSkillError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = "ThemeSkillError";
    this.code = code;
    this.details = details;
  }
}
