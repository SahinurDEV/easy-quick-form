import nodemailer, { type Transporter } from 'nodemailer';
import { env } from './env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Email is an optional integration: it needs SMTP_HOST and SMTP_FROM. */
export const isEmailConfigured = () => Boolean(env.SMTP_HOST && env.SMTP_FROM);

let transporter: Transporter | undefined;

const getTransporter = () => {
  if (!transporter) {
    const port = Number(env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
      auth: env.SMTP_USER
        ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
        : undefined,
      // Don't let a slow mail server hold sockets open for minutes.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transporter;
};

// An object so tests can replace `send` and never talk to a mail server.
export const mailer = {
  async send(message: MailMessage): Promise<void> {
    await getTransporter().sendMail({ from: env.SMTP_FROM, ...message });
  },
};
