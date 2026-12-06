"use client";
// components/ContactForm.tsx
import Heading from "@/components/Heading";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContactForm as ContactFormData } from "@/interfaces/ContactForm";
import FormInput from "@/components/FormInput";
import useBotCheckFailureReport from "@/hooks/useBotCheckFailureReport";
import { TURNSTILE_ACTION } from "@/lib/turnstile";

/** If the spam check hasn't succeeded, failed or asked for a click by then, treat it as stuck. */
export const BOT_CHECK_TIMEOUT_MS = 20000;
import { Turnstile, TurnstileInstance } from "@marsidev/react-turnstile";

type MessageType = "success" | "error" | null;

const ContactForm: React.FC = () => {
  const [formData, setFormData] = useState<ContactFormData>({
    name: "",
    email: "",
    subject: "",
    message: "",
    website: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [messageType, setMessageType] = useState<MessageType>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileInstance>(null);
  const [botCheckError, setBotCheckError] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const watchdog = useRef<number | null>(null);

  const clearWatchdog = useCallback(() => {
    if (watchdog.current) window.clearTimeout(watchdog.current);
    watchdog.current = null;
  }, []);

  const failBotCheck = useCallback(
    (code: string) => {
      clearWatchdog();
      setTurnstileToken(null);
      setBotCheckError(code);
    },
    [clearWatchdog]
  );

  // Catches the case where Cloudflare's script never loads or never answers,
  // which otherwise leaves the button silently disabled. Restarts on retry.
  useEffect(() => {
    watchdog.current = window.setTimeout(
      () => failBotCheck("no-response"),
      BOT_CHECK_TIMEOUT_MS
    );
    return clearWatchdog;
  }, [widgetKey, failBotCheck, clearWatchdog]);

  // Stable identity so the widget (and test stubs) don't see a new callback
  // on every render.
  const handleBotCheckSuccess = useCallback(
    (token: string) => {
      clearWatchdog();
      setBotCheckError(null);
      setTurnstileToken(token);
    },
    [clearWatchdog]
  );

  const retryBotCheck = () => {
    setBotCheckError(null);
    setTurnstileToken(null);
    setWidgetKey((key) => key + 1); // remount the widget for a clean retry
  };

  useBotCheckFailureReport(botCheckError, formData);

  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = event.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setStatusMessage("");
    setMessageType(null);

    try {
      const response = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, turnstileToken }),
      });

      const result = await response.json();

      if (response.ok) {
        setStatusMessage(result.message || "Email sent successfully!");
        setMessageType("success");
        setFormData({
          name: "",
          email: "",
          subject: "",
          message: "",
          website: "",
        });
      } else {
        setStatusMessage(result.message || "Failed to send email.");
        setMessageType("error");
      }
    } catch (error) {
      setStatusMessage("An error occurred while sending the email.");
      setMessageType("error");
      console.error("Email send error:", error);
    } finally {
      setIsLoading(false);
      turnstileRef.current?.reset();
      setTurnstileToken(null);
    }
  };

  return (
    <div className="leading-loose">
      <form
        onSubmit={handleSubmit}
        className="bg-light-1 dark:bg-dark-1 rounded-xl text-left p-6 sm:p-8"
      >
        <Heading text="Contact Form" />
        <FormInput
          inputLabel="Full Name"
          labelFor="name"
          inputType="text"
          inputId="name"
          inputName="name"
          placeholderText="Your Name"
          ariaLabelName="Name"
          onChange={handleChange}
          value={formData.name}
        />
        <FormInput
          inputLabel="Email"
          labelFor="email"
          inputType="email"
          inputId="email"
          inputName="email"
          placeholderText="Your Email"
          ariaLabelName="Email"
          onChange={handleChange}
          value={formData.email}
        />
        <FormInput
          inputLabel="Subject"
          labelFor="subject"
          inputType="text"
          inputId="subject"
          inputName="subject"
          placeholderText="Subject"
          ariaLabelName="Subject"
          onChange={handleChange}
          value={formData.subject}
        />

        <div className="mb-4">
          <label
            className="block text-lg text-dark-2 dark:text-light-2 mb-1"
            htmlFor="message"
          >
            Message
          </label>
          <textarea
            className="w-full px-5 py-2 border text-dark-2 dark:text-light-2 bg-white dark:bg-black border-dark-2 dark:border-light-2 rounded-md shadow-sm text-md"
            id="message"
            name="message"
            cols={14}
            rows={6}
            aria-label="Message"
            onChange={handleChange}
            value={formData.message}
            required
          ></textarea>
        </div>

        <input
          type="text"
          name="website"
          value={formData.website}
          onChange={handleChange}
          className="honeypot"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />

        <div className="mb-4">
          <Turnstile
            key={widgetKey}
            ref={turnstileRef}
            siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""}
            onSuccess={handleBotCheckSuccess}
            onExpire={() => setTurnstileToken(null)}
            onError={(code) => failBotCheck(code || "unknown")}
            onUnsupported={() => failBotCheck("unsupported")}
            onTimeout={() => failBotCheck("interactive-timeout")}
            onBeforeInteractive={clearWatchdog}
            scriptOptions={{
              onError: () => failBotCheck("script-load-failed"),
            }}
            options={{
              action: TURNSTILE_ACTION,
              theme: "auto",
              appearance: "interaction-only",
            }}
          />
          {botCheckError && (
            <div
              role="alert"
              className="text-sm sm:text-base text-red-600 dark:text-red-400"
            >
              <p>
                We couldn&apos;t complete the spam check, so your message
                can&apos;t be sent yet. Please try again. If it keeps happening,
                turn off ad blocking or strict privacy settings for this site,
                or try a different browser.
              </p>
              <button
                type="button"
                onClick={retryBotCheck}
                className="font-medium underline hover:opacity-80"
              >
                Try again
              </button>
            </div>
          )}
        </div>

        <div>
          <button
            type="submit"
            disabled={isLoading || !turnstileToken}
            aria-label="Send Message"
            className="text-light-1 dark:text-light-1 bg-accent-dark dark:bg-accent-dark hover:bg-accent-light dark:hover:bg-accent-light disabled:opacity-50 disabled:cursor-not-allowed font-general-medium flex justify-center items-center w-40 sm:w-40 mb-6 sm:mb-0 text-lg py-2.5 sm:py-3 rounded-lg duration-300"
          >
            <span className="text-sm sm:text-lg">
              {isLoading ? "Sending..." : "Send Message"}
            </span>
          </button>
          {statusMessage && (
            <div
              className={`mt-4 text-lg font-medium ${
                messageType === "success"
                  ? "text-green-600 dark:text-green-400"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {statusMessage}
            </div>
          )}
        </div>
      </form>
    </div>
  );
};

export default ContactForm;
