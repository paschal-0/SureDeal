import { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../../context/auth-context";
import {
  registerMobile,
  requestPasswordResetMobile,
  resendVerifyEmailMobile,
  resetPasswordMobile,
  verifyEmailMobile,
} from "../../lib/mobile-auth-api";

type AuthMode = "login" | "register" | "verify" | "forgot" | "reset";

export function LoginScreen() {
  const { signIn, error, clearError, apiBaseUrl } = useAuth();
  const [mode, setMode] = useState<AuthMode>("login");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginOtp, setLoginOtp] = useState("");

  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPhone, setRegisterPhone] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState("");

  const [verifyEmail, setVerifyEmail] = useState("");
  const [verifyCode, setVerifyCode] = useState("");

  const [forgotEmail, setForgotEmail] = useState("");

  const [resetEmail, setResetEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");

  const canSubmit = useMemo(() => {
    if (submitting) return false;

    if (mode === "login") {
      return loginEmail.trim().length > 0 && loginPassword.trim().length > 0;
    }

    if (mode === "register") {
      return (
        registerName.trim().length >= 2 &&
        registerEmail.trim().length > 0 &&
        registerPassword.trim().length >= 8 &&
        registerConfirmPassword.trim().length >= 8
      );
    }

    if (mode === "verify") {
      return verifyEmail.trim().length > 0 && verifyCode.trim().length === 6;
    }

    if (mode === "forgot") {
      return forgotEmail.trim().length > 0;
    }

    return (
      resetEmail.trim().length > 0 &&
      resetToken.trim().length > 0 &&
      resetPassword.trim().length >= 8 &&
      resetConfirmPassword.trim().length >= 8
    );
  }, [
    forgotEmail,
    loginEmail,
    loginPassword,
    mode,
    registerConfirmPassword,
    registerEmail,
    registerName,
    registerPassword,
    resetConfirmPassword,
    resetEmail,
    resetPassword,
    resetToken,
    submitting,
    verifyCode,
    verifyEmail,
  ]);

  function switchMode(next: AuthMode) {
    setMode(next);
    setLocalError(null);
    setInfo(null);
    clearError();
  }

  async function onSubmit() {
    if (!canSubmit) return;

    setSubmitting(true);
    setLocalError(null);
    setInfo(null);
    clearError();

    try {
      if (mode === "login") {
        await signIn({
          email: loginEmail.trim().toLowerCase(),
          password: loginPassword,
          otp: loginOtp.trim().length > 0 ? loginOtp.trim() : undefined,
        });
        return;
      }

      if (mode === "register") {
        if (registerPassword !== registerConfirmPassword) {
          throw new Error("Passwords do not match.");
        }

        const response = await registerMobile({
          name: registerName.trim(),
          email: registerEmail.trim().toLowerCase(),
          password: registerPassword,
          phone: registerPhone.trim().length > 0 ? registerPhone.trim() : undefined,
          acceptTerms: true,
          acceptPrivacy: true,
        });

        setVerifyEmail(registerEmail.trim().toLowerCase());
        setInfo(response.message);
        setMode("verify");
        return;
      }

      if (mode === "verify") {
        const response = await verifyEmailMobile({
          email: verifyEmail.trim().toLowerCase(),
          code: verifyCode.trim(),
        });
        setInfo(response.message);
        setMode("login");
        setLoginEmail(verifyEmail.trim().toLowerCase());
        setVerifyCode("");
        return;
      }

      if (mode === "forgot") {
        const response = await requestPasswordResetMobile({
          email: forgotEmail.trim().toLowerCase(),
        });
        setInfo(response.message);
        setResetEmail(forgotEmail.trim().toLowerCase());
        setMode("reset");
        return;
      }

      if (resetPassword !== resetConfirmPassword) {
        throw new Error("Passwords do not match.");
      }

      const response = await resetPasswordMobile({
        email: resetEmail.trim().toLowerCase(),
        token: resetToken.trim(),
        password: resetPassword,
        confirmPassword: resetConfirmPassword,
      });
      setInfo(response.message);
      setMode("login");
      setLoginEmail(resetEmail.trim().toLowerCase());
      setResetToken("");
      setResetPassword("");
      setResetConfirmPassword("");
    } catch (authError) {
      if (authError instanceof Error) {
        setLocalError(authError.message);
      } else {
        setLocalError("Unable to complete request.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function onResendVerification() {
    if (!verifyEmail.trim()) return;

    setSubmitting(true);
    setLocalError(null);
    setInfo(null);
    try {
      const response = await resendVerifyEmailMobile({
        email: verifyEmail.trim().toLowerCase(),
      });
      setInfo(response.message);
    } catch (resendError) {
      if (resendError instanceof Error) {
        setLocalError(resendError.message);
      } else {
        setLocalError("Unable to resend verification code.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.brand}>SureDeal</Text>
            <Text style={styles.subtitle}>{subtitleForMode(mode)}</Text>
          </View>

          <View style={styles.card}>
            {mode === "login" ? (
              <>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={loginEmail}
                  onChangeText={setLoginEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                  placeholder="buyer@example.com"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Password</Text>
                <TextInput
                  value={loginPassword}
                  onChangeText={setLoginPassword}
                  secureTextEntry
                  style={styles.input}
                  placeholder="Enter your password"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>OTP (optional, required if MFA enabled)</Text>
                <TextInput
                  value={loginOtp}
                  onChangeText={setLoginOtp}
                  keyboardType="number-pad"
                  style={styles.input}
                  placeholder="123456"
                  placeholderTextColor="#8c9584"
                  maxLength={6}
                />
              </>
            ) : null}

            {mode === "register" ? (
              <>
                <Text style={styles.label}>Full Name</Text>
                <TextInput
                  value={registerName}
                  onChangeText={setRegisterName}
                  style={styles.input}
                  placeholder="Jane Doe"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={registerEmail}
                  onChangeText={setRegisterEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                  placeholder="jane@example.com"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Phone (optional)</Text>
                <TextInput
                  value={registerPhone}
                  onChangeText={setRegisterPhone}
                  keyboardType="phone-pad"
                  style={styles.input}
                  placeholder="08012345678"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Password</Text>
                <TextInput
                  value={registerPassword}
                  onChangeText={setRegisterPassword}
                  secureTextEntry
                  style={styles.input}
                  placeholder="At least 8 chars, 1 uppercase, 1 number"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Confirm Password</Text>
                <TextInput
                  value={registerConfirmPassword}
                  onChangeText={setRegisterConfirmPassword}
                  secureTextEntry
                  style={styles.input}
                  placeholder="Repeat password"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.helpText}>
                  By signing up, you accept SureDeal terms and privacy policy.
                </Text>
              </>
            ) : null}

            {mode === "verify" ? (
              <>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={verifyEmail}
                  onChangeText={setVerifyEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                  placeholder="jane@example.com"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Verification Code</Text>
                <TextInput
                  value={verifyCode}
                  onChangeText={setVerifyCode}
                  keyboardType="number-pad"
                  style={styles.input}
                  placeholder="6-digit code"
                  placeholderTextColor="#8c9584"
                  maxLength={6}
                />

                <Pressable
                  onPress={() => void onResendVerification()}
                  disabled={submitting || verifyEmail.trim().length === 0}
                >
                  <Text style={styles.linkText}>Resend verification code</Text>
                </Pressable>
              </>
            ) : null}

            {mode === "forgot" ? (
              <>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={forgotEmail}
                  onChangeText={setForgotEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                  placeholder="jane@example.com"
                  placeholderTextColor="#8c9584"
                />
                <Text style={styles.helpText}>
                  We will send a reset token/link to this email if the account exists.
                </Text>
              </>
            ) : null}

            {mode === "reset" ? (
              <>
                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={resetEmail}
                  onChangeText={setResetEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                  placeholder="jane@example.com"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Reset Token</Text>
                <TextInput
                  value={resetToken}
                  onChangeText={setResetToken}
                  autoCapitalize="none"
                  style={styles.input}
                  placeholder="Paste token from email"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>New Password</Text>
                <TextInput
                  value={resetPassword}
                  onChangeText={setResetPassword}
                  secureTextEntry
                  style={styles.input}
                  placeholder="At least 8 chars"
                  placeholderTextColor="#8c9584"
                />

                <Text style={styles.label}>Confirm New Password</Text>
                <TextInput
                  value={resetConfirmPassword}
                  onChangeText={setResetConfirmPassword}
                  secureTextEntry
                  style={styles.input}
                  placeholder="Repeat new password"
                  placeholderTextColor="#8c9584"
                />
              </>
            ) : null}

            {localError || error ? (
              <Text style={styles.errorText}>{localError ?? error}</Text>
            ) : null}
            {info ? <Text style={styles.successText}>{info}</Text> : null}

            <Pressable
              onPress={() => void onSubmit()}
              disabled={!canSubmit}
              style={[styles.button, !canSubmit && styles.buttonDisabled]}
            >
              <Text style={styles.buttonText}>{buttonLabel(mode, submitting)}</Text>
            </Pressable>

            <View style={styles.authSwitches}>
              {mode !== "login" ? (
                <Pressable onPress={() => switchMode("login")}>
                  <Text style={styles.linkText}>Back to sign in</Text>
                </Pressable>
              ) : null}

              {mode === "login" ? (
                <>
                  <Pressable onPress={() => switchMode("register")}>
                    <Text style={styles.linkText}>Create account</Text>
                  </Pressable>
                  <Pressable onPress={() => switchMode("forgot")}>
                    <Text style={styles.linkText}>Forgot password</Text>
                  </Pressable>
                  <Pressable onPress={() => switchMode("verify")}>
                    <Text style={styles.linkText}>Verify email</Text>
                  </Pressable>
                </>
              ) : null}

              {mode === "forgot" ? (
                <Pressable onPress={() => switchMode("reset")}>
                  <Text style={styles.linkText}>Have a reset token?</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.meta}>
            <Text style={styles.metaLabel}>Backend</Text>
            <Text style={styles.metaValue}>{apiBaseUrl}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function subtitleForMode(mode: AuthMode) {
  if (mode === "login") return "Mobile Buyer/Seller Sign In";
  if (mode === "register") return "Create your SureDeal account";
  if (mode === "verify") return "Verify your email with OTP";
  if (mode === "forgot") return "Request password reset";
  return "Reset your password";
}

function buttonLabel(mode: AuthMode, submitting: boolean) {
  if (!submitting) {
    if (mode === "login") return "Sign In";
    if (mode === "register") return "Create Account";
    if (mode === "verify") return "Verify Email";
    if (mode === "forgot") return "Send Reset Link";
    return "Reset Password";
  }

  if (mode === "login") return "Signing in...";
  if (mode === "register") return "Creating...";
  if (mode === "verify") return "Verifying...";
  if (mode === "forgot") return "Sending...";
  return "Resetting...";
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f8faf3",
  },
  container: {
    flex: 1,
    padding: 20,
  },
  scroll: {
    gap: 16,
    paddingBottom: 24,
  },
  header: {
    marginTop: 8,
  },
  brand: {
    fontSize: 34,
    fontWeight: "800",
    color: "#191c18",
  },
  subtitle: {
    marginTop: 6,
    fontSize: 16,
    color: "#556152",
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    backgroundColor: "#fff",
    padding: 16,
    gap: 8,
  },
  label: {
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#747963",
    fontWeight: "700",
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d6dacf",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: "#191c18",
    fontSize: 15,
    backgroundColor: "#fff",
  },
  helpText: {
    fontSize: 12,
    color: "#747963",
    marginTop: 2,
  },
  errorText: {
    color: "#ba1a1a",
    fontSize: 13,
    marginTop: 6,
  },
  successText: {
    color: "#006e2d",
    fontSize: 13,
    marginTop: 6,
  },
  button: {
    marginTop: 12,
    backgroundColor: "#c8f542",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#3b4d00",
    fontWeight: "700",
    fontSize: 15,
  },
  authSwitches: {
    marginTop: 10,
    gap: 8,
    alignItems: "flex-start",
  },
  linkText: {
    color: "#3b4d00",
    fontWeight: "700",
    fontSize: 13,
  },
  meta: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e3dd",
    padding: 12,
    backgroundColor: "#fff",
  },
  metaLabel: {
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#747963",
    fontWeight: "700",
  },
  metaValue: {
    marginTop: 4,
    color: "#191c18",
    fontWeight: "600",
    fontSize: 13,
  },
});
