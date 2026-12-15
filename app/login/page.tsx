"use client";

import { FormEvent, Fragment, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import LoginScene from "../../components/LoginScene";
import { apiRequest, LoginResponse, saveToken } from "../../lib/api";

type Mode = "login" | "register";
type LoginLanguage = "English" | "Hindi" | "Kannada";
type MascotMood = "dance" | "peek" | "cheer" | "shake";

type LoginCopy = {
  brandLine: string;
  heroEyebrow: string;
  heroHeadline: string;
  heroDescription: string;
  loginHeading: string;
  registerHeading: string;
  loginDescription: string;
  registerDescription: string;
  accountAction: string;
  login: string;
  register: string;
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  showPassword: string;
  hidePassword: string;
  passwordStrength: string;
  strengthWeak: string;
  strengthFair: string;
  strengthGood: string;
  strengthStrong: string;
  loginBusy: string;
  createAccount: string;
  loginSuccess: string;
  protectedAccess: string;
  genericError: string;
  displayLanguage: string;
  bubbleDance: string;
  bubblePeek: string;
  bubbleCheer: string;
  bubbleShake: string;
};

const loginCopy: Record<LoginLanguage, LoginCopy> = {
  English: {
    brandLine: "A healthier way to grow",
    heroEyebrow: "Precision irrigation",
    heroHeadline: "Grow more with every drop.",
    heroDescription: "Keep your fields, soil moisture, and local weather working together.",
    loginHeading: "Welcome back",
    registerHeading: "Create your farmer account",
    loginDescription: "Your farm dashboard is ready when you are. Sign in with your mobile number and password.",
    registerDescription: "Create an account to bring your fields and irrigation guidance together.",
    accountAction: "Account action",
    login: "Login",
    register: "Register",
    fullName: "Full name",
    email: "Email address for irrigation alerts",
    mobile: "Mobile number",
    password: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    passwordStrength: "Password strength",
    strengthWeak: "Weak",
    strengthFair: "Fair",
    strengthGood: "Good",
    strengthStrong: "Strong",
    loginBusy: "Please wait...",
    createAccount: "Create account",
    loginSuccess: "Welcome back, let's grow!",
    protectedAccess: "Protected access · Your password is securely hashed",
    genericError: "Unable to sign in. Please try again.",
    displayLanguage: "Display language",
    bubbleDance: "Namaste! Ready to water the fields?",
    bubblePeek: "Don't worry, I won't look!",
    bubbleCheer: "Welcome back, let's grow!",
    bubbleShake: "Hmm, check your number or password.",
  },
  Hindi: {
    brandLine: "खेती को बेहतर बनाने का तरीका",
    heroEyebrow: "सटीक सिंचाई",
    heroHeadline: "हर बूंद से बेहतर उगाएँ।",
    heroDescription: "अपने खेत, मिट्टी की नमी और स्थानीय मौसम को साथ जोड़ें।",
    loginHeading: "वापस स्वागत है",
    registerHeading: "अपना किसान खाता बनाएँ",
    loginDescription: "आपका खेत डैशबोर्ड तैयार है। मोबाइल नंबर और पासवर्ड से साइन इन करें।",
    registerDescription: "अपने खेत और सिंचाई मार्गदर्शन को एक साथ लाने के लिए खाता बनाएँ।",
    accountAction: "खाता विकल्प",
    login: "लॉगिन",
    register: "रजिस्टर",
    fullName: "पूरा नाम",
    email: "सिंचाई अलर्ट के लिए ईमेल",
    mobile: "मोबाइल नंबर",
    password: "पासवर्ड",
    showPassword: "पासवर्ड दिखाएँ",
    hidePassword: "पासवर्ड छिपाएँ",
    passwordStrength: "पासवर्ड की मज़बूती",
    strengthWeak: "कमज़ोर",
    strengthFair: "ठीक",
    strengthGood: "अच्छा",
    strengthStrong: "मज़बूत",
    loginBusy: "कृपया प्रतीक्षा करें...",
    createAccount: "खाता बनाएँ",
    loginSuccess: "वापस स्वागत है, चलिए आगे बढ़ें!",
    protectedAccess: "सुरक्षित प्रवेश · आपका पासवर्ड सुरक्षित रूप से हैश किया जाता है",
    genericError: "साइन इन नहीं हो सका। कृपया फिर कोशिश करें।",
    displayLanguage: "प्रदर्शन भाषा",
    bubbleDance: "नमस्ते! खेतों में पानी देने के लिए तैयार हैं?",
    bubblePeek: "चिंता न करें, मैं नहीं देखूँगा!",
    bubbleCheer: "वापस स्वागत है, चलिए आगे बढ़ें!",
    bubbleShake: "हम्म, नंबर या पासवर्ड जाँचें।",
  },
  Kannada: {
    brandLine: "ಬೆಳೆ ಬೆಳೆಯಲು ಆರೋಗ್ಯಕರ ಮಾರ್ಗ",
    heroEyebrow: "ನಿಖರ ನೀರಾವರಿ",
    heroHeadline: "ಪ್ರತಿ ಹನಿಯಿಂದ ಹೆಚ್ಚು ಬೆಳೆ ಬೆಳೆಯಿರಿ.",
    heroDescription: "ನಿಮ್ಮ ಹೊಲ, ಮಣ್ಣಿನ ತೇವಾಂಶ ಮತ್ತು ಸ್ಥಳೀಯ ಹವಾಮಾನವನ್ನು ಒಟ್ಟಿಗೆ ನಿರ್ವಹಿಸಿ.",
    loginHeading: "ಮತ್ತೆ ಸ್ವಾಗತ",
    registerHeading: "ನಿಮ್ಮ ರೈತ ಖಾತೆ ರಚಿಸಿ",
    loginDescription: "ನಿಮ್ಮ ಕೃಷಿ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಸಿದ್ಧವಾಗಿದೆ. ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್‌ನಿಂದ ಸೈನ್ ಇನ್ ಮಾಡಿ.",
    registerDescription: "ನಿಮ್ಮ ಹೊಲಗಳು ಮತ್ತು ನೀರಾವರಿ ಮಾರ್ಗದರ್ಶನವನ್ನು ಒಟ್ಟಿಗೆ ಪಡೆಯಲು ಖಾತೆ ರಚಿಸಿ.",
    accountAction: "ಖಾತೆ ಆಯ್ಕೆ",
    login: "ಲಾಗಿನ್",
    register: "ನೋಂದಣಿ",
    fullName: "ಪೂರ್ಣ ಹೆಸರು",
    email: "ನೀರಾವರಿ ಎಚ್ಚರಿಕೆಗಳಿಗಾಗಿ ಇಮೇಲ್",
    mobile: "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
    password: "ಪಾಸ್‌ವರ್ಡ್",
    showPassword: "ಪಾಸ್‌ವರ್ಡ್ ತೋರಿಸಿ",
    hidePassword: "ಪಾಸ್‌ವರ್ಡ್ ಮರೆಮಾಡಿ",
    passwordStrength: "ಪಾಸ್‌ವರ್ಡ್ ಸಾಮರ್ಥ್ಯ",
    strengthWeak: "ದುರ್ಬಲ",
    strengthFair: "ಸಾಧಾರಣ",
    strengthGood: "ಉತ್ತಮ",
    strengthStrong: "ಬಲವಾದ",
    loginBusy: "ದಯವಿಟ್ಟು ನಿರೀಕ್ಷಿಸಿ...",
    createAccount: "ಖಾತೆ ರಚಿಸಿ",
    loginSuccess: "ಮತ್ತೆ ಸ್ವಾಗತ, ಬೆಳೆ ಬೆಳೆಸೋಣ!",
    protectedAccess: "ಸುರಕ್ಷಿತ ಪ್ರವೇಶ · ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ಸುರಕ್ಷಿತವಾಗಿ ಹ್ಯಾಶ್ ಮಾಡಲಾಗಿದೆ",
    genericError: "ಸೈನ್ ಇನ್ ಆಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    displayLanguage: "ಪ್ರದರ್ಶನ ಭಾಷೆ",
    bubbleDance: "ನಮಸ್ಕಾರ! ಹೊಲಗಳಿಗೆ ನೀರುಣಿಸಲು ಸಿದ್ಧರಿದ್ದೀರಾ?",
    bubblePeek: "ಚಿಂತಿಸಬೇಡಿ, ನಾನು ನೋಡುವುದಿಲ್ಲ!",
    bubbleCheer: "ಮತ್ತೆ ಸ್ವಾಗತ, ಬೆಳೆ ಬೆಳೆಸೋಣ!",
    bubbleShake: "ಹ್ಮ್, ನಿಮ್ಮ ಸಂಖ್ಯೆ ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ಪರಿಶೀಲಿಸಿ.",
  },
};

const languageOptions: Array<{ value: LoginLanguage; label: string; locale: string }> = [
  { value: "English", label: "English", locale: "English" },
  { value: "Hindi", label: "हिंदी", locale: "Hindi" },
  { value: "Kannada", label: "ಕನ್ನಡ", locale: "Kannada" },
];

function isLoginLanguage(value: string | null): value is LoginLanguage {
  return value === "English" || value === "Hindi" || value === "Kannada";
}

function subscribeToLoginLanguage(onChange: () => void) {
  window.addEventListener("smartfarm-preferences-change", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("smartfarm-preferences-change", onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getLoginLanguageSnapshot(): LoginLanguage {
  const savedLanguage = window.localStorage.getItem("smartfarm-language");
  return isLoginLanguage(savedLanguage) ? savedLanguage : "English";
}

function getServerLoginLanguageSnapshot(): LoginLanguage {
  return "English";
}

function getPasswordStrength(value: string): number {
  if (!value) return 0;
  return Math.min(
    4,
    Number(value.length >= 8)
      + Number(value.length >= 12)
      + Number(/[a-z]/.test(value) && /[A-Z]/.test(value))
      + Number(/\d/.test(value) && /[^A-Za-z0-9]/.test(value)),
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [success, setSuccess] = useState(false);
  const language = useSyncExternalStore(
    subscribeToLoginLanguage,
    getLoginLanguageSnapshot,
    getServerLoginLanguageSnapshot,
  );
  const copy = loginCopy[language];
  const strength = getPasswordStrength(password);
  const strengthLabel = [
    copy.strengthWeak,
    copy.strengthWeak,
    copy.strengthFair,
    copy.strengthGood,
    copy.strengthStrong,
  ][strength];
  const mascotMood: MascotMood = success
    ? "cheer"
    : error
      ? "shake"
      : passwordFocused
        ? "peek"
        : "dance";
  const mascotBubble = success
    ? copy.bubbleCheer
    : error
      ? copy.bubbleShake
      : passwordFocused
        ? copy.bubblePeek
        : copy.bubbleDance;

  useEffect(() => {
    if (!success) return;
    const redirect = window.setTimeout(() => router.replace("/"), 900);
    return () => window.clearTimeout(redirect);
  }, [router, success]);

  function changeLanguage(nextLanguage: LoginLanguage) {
    window.localStorage.setItem("smartfarm-language", nextLanguage);
    window.dispatchEvent(new Event("smartfarm-preferences-change"));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      if (mode === "register") {
        await apiRequest(
          "/auth/register",
          {
            method: "POST",
            body: JSON.stringify({ name, mobile, email, password }),
          },
          false,
        );
      }

      const session = await apiRequest<LoginResponse>(
        "/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ mobile, password }),
        },
        false,
      );
      saveToken(session.access_token);
      setSuccess(true);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : copy.genericError,
      );
    } finally {
      setBusy(false);
    }
  }

  const headlineWords = copy.heroHeadline.split(" ");

  return (
    <main className="auth-shell">
      <div className="auth-layout">
        <aside className="auth-image">
          <LoginScene mood="calm" mascotMood={mascotMood} bubble={mascotBubble} />
          <div className="auth-image__content">
            <p className="auth-image__eyebrow">{copy.heroEyebrow}</p>
            <h2 className="auth-image__title" aria-label={copy.heroHeadline}>
              {headlineWords.map((word, index) => (
                <Fragment key={`${word}-${index}`}>
                  <span
                    className={`auth-image__title-word${word.toLowerCase().startsWith("drop") ? " auth-image__title-word--water" : ""}`}
                    style={{ animationDelay: `${index * 80}ms` }}
                    aria-hidden="true"
                  >
                    {word}
                  </span>
                  {index < headlineWords.length - 1 ? " " : null}
                </Fragment>
              ))}
            </h2>
            <p className="auth-image__description">{copy.heroDescription}</p>
          </div>
        </aside>

        <section className="auth-card">
          <div className="auth-card__header">
            <div className="auth-brand">
              <span className="app-brand__mark" aria-hidden="true"><span /></span>
              <div>
                <p className="auth-wordmark">SMARTFARM</p>
                <p className="auth-brand__tagline">{copy.brandLine}</p>
              </div>
            </div>
            <div className="auth-language-switch" role="group" aria-label={copy.displayLanguage}>
              {languageOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`auth-language-switch__option${language === option.value ? " is-selected" : ""}`}
                  aria-label={option.locale}
                  aria-pressed={language === option.value}
                  onClick={() => changeLanguage(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <h1 className="auth-heading">
            {mode === "login" ? copy.loginHeading : copy.registerHeading}
          </h1>
          <p className="auth-intro">
            {mode === "login" ? copy.loginDescription : copy.registerDescription}
          </p>

          <div className="auth-mode-toggle" role="tablist" aria-label={copy.accountAction}>
            {(["login", "register"] as const).map((nextMode) => (
              <button
                key={nextMode}
                type="button"
                role="tab"
                aria-selected={mode === nextMode}
                onClick={() => {
                  setMode(nextMode);
                  setError("");
                }}
                className="login-tab"
              >
                {mode === nextMode && <motion.span layoutId="login-mode-indicator" className="login-mode-indicator" />}
                {nextMode === "login" ? copy.login : copy.register}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === "register" && (
              <>
                <label className="auth-field">
                  <span>{copy.fullName}</span>
                  <input
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={100}
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setError("");
                    }}
                    placeholder=" "
                    className="form-control"
                  />
                </label>
                <label className="auth-field">
                  <span>{copy.email}</span>
                  <input
                    autoComplete="email"
                    type="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setError("");
                    }}
                    placeholder=" "
                    className="form-control"
                  />
                </label>
              </>
            )}

            <label className="auth-field auth-mobile-field">
              <span className="auth-field-label">{copy.mobile}</span>
              <div className="auth-mobile-control">
                <span className="auth-country-code" aria-hidden="true">+91</span>
                <input
                  autoComplete="tel"
                  type="tel"
                  required
                  pattern="\+?[0-9]{10,13}"
                  value={mobile}
                  onChange={(event) => {
                    setMobile(event.target.value);
                    setError("");
                  }}
                  placeholder=" "
                  className="form-control"
                />
              </div>
            </label>

            <div className="auth-field auth-password-field">
              <label htmlFor="login-password"><span className="auth-field-label">{copy.password}</span></label>
              <input
                id="login-password"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                value={password}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                }}
                placeholder=" "
                className="form-control"
              />
              <button
                type="button"
                className="password-visibility"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? copy.hidePassword : copy.showPassword}
              >
                {showPassword ? copy.hidePassword : copy.showPassword}
              </button>
              {mode === "register" && (
                <div
                  className="password-strength"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={4}
                  aria-valuenow={strength}
                  aria-label={`${copy.passwordStrength}: ${strengthLabel}`}
                >
                  <div className={`password-plant${strength ? " is-growing" : ""}`} aria-hidden="true">
                    <span className="password-plant__stem" style={{ transform: `scaleY(${strength / 4})` }} />
                    {[0, 1, 2, 3].map((leaf) => (
                      <span
                        key={leaf}
                        className={`password-plant__leaf password-plant__leaf--${leaf + 1}${leaf < strength ? " is-grown" : ""}`}
                      />
                    ))}
                  </div>
                  <span className="password-strength__copy">
                    {copy.passwordStrength}: <strong>{strengthLabel}</strong>
                  </span>
                </div>
              )}
            </div>

            {error && (
              <p role="alert" aria-live="polite" className="auth-error">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || success}
              aria-busy={busy}
              className={`login-submit${busy ? " login-submit--busy" : ""}${success ? " login-success" : ""}`}
            >
              <span className="login-submit__content">
                {success ? (
                  <><span aria-hidden="true">✓</span> {copy.loginSuccess}</>
                ) : busy ? (
                  copy.loginBusy
                ) : mode === "login" ? (
                  copy.login
                ) : (
                  copy.createAccount
                )}
              </span>
            </button>
          </form>

          <p className="auth-protected">{copy.protectedAccess}</p>
        </section>
      </div>
    </main>
  );
}
