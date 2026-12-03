import { sendMagicLink, signup } from "../actions";
import { AuthForm } from "../auth-form";

export default function SignupPage() {
  return <AuthForm passwordAction={signup} magicAction={sendMagicLink} mode="signup" />;
}
