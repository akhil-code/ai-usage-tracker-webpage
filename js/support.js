// Support page: the feedback form.
(function () {
  "use strict";

  // Served by next-app; local static previews post to a local next dev server.
  var isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  var API_ORIGIN = isLocal ? "http://localhost:3000" : "https://url2.at";
  var FEEDBACK_URL = API_ORIGIN + "/api/cursor-tracker/feedback";
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  var form = document.getElementById("feedback-form");
  var type = form.elements.namedItem("type");
  var description = form.elements.namedItem("description");
  var email = form.elements.namedItem("email");
  var submit = document.getElementById("feedback-submit");
  var status = document.getElementById("feedback-status");

  // The button is off in the HTML because the form can't send without this script.
  submit.disabled = false;

  function setError(field, message) {
    document.getElementById(field.id + "-error").textContent = message;
    if (message) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
  }

  function setStatus(message, isError) {
    status.classList.toggle("is-error", Boolean(isError));
    status.textContent = message;
  }

  async function submitFeedback(body) {
    var fallback = "Your message could not be sent. Please try again, or email us.";
    try {
      var response = await fetch(FEEDBACK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      var data = {};
      try {
        data = (await response.json()) || {};
      } catch (e) {
        data = {};
      }
      if (!response.ok || data.hasError || data.error) {
        var message = (typeof data.error === "string" && data.error) || data.message || fallback;
        return { hasError: true, message: message };
      }
      return data;
    } catch (e) {
      return { hasError: true, message: fallback };
    }
  }

  [description, email].forEach(function (field) {
    field.addEventListener("input", function () {
      setError(field, "");
      setStatus("");
    });
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (submit.disabled) return;

    var body = { type: type.value, description: description.value.trim() };
    var address = email.value.trim();
    if (address) body.email = address;

    var badDescription = body.description.length < 10;
    var badEmail = address !== "" && !EMAIL_RE.test(address);
    setStatus("");
    setError(description, badDescription ? "Please write at least 10 characters." : "");
    setError(email, badEmail ? "That email address looks incomplete." : "");
    if (badDescription || badEmail) {
      (badDescription ? description : email).focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = "Sending";
    form.setAttribute("aria-busy", "true");
    var result = await submitFeedback(body);
    form.removeAttribute("aria-busy");
    submit.textContent = "Send message";
    submit.disabled = false;
    // Disabling the button drops keyboard focus, so put it back unless the person has moved on.
    if (document.activeElement === document.body) submit.focus({ preventScroll: true });

    if (result.hasError) {
      setStatus(result.message, true);
      return;
    }
    form.reset();
    setStatus(result.message || "Message sent. Thank you.");
  });
})();
