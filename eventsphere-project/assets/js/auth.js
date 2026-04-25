document.addEventListener("DOMContentLoaded", () => {
  const tabs = document.querySelectorAll(".tab");
  const panels = document.querySelectorAll(".tab-panel");
  const messageBox = document.getElementById("auth-message");
  const registerForm = document.getElementById("register-form");
  const loginForm = document.getElementById("login-form");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((item) => item.classList.remove("active"));
      panels.forEach((panel) => panel.classList.remove("active"));
      tab.classList.add("active");
      document.getElementById(tab.dataset.target).classList.add("active");
    });
  });

  registerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    registerUser(registerForm, messageBox).catch((error) => {
      messageBox.textContent = error.message;
    });
  });

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    loginUser(loginForm, messageBox).catch((error) => {
      messageBox.textContent = error.message;
    });
  });
});

async function registerUser(form, messageBox) {
  const formData = new FormData(form);
  const response = await apiRequest("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
      role: formData.get("role")
    })
  });

  saveSession(response.user);
  form.reset();
  messageBox.textContent = `${response.message} Welcome, ${response.user.name}.`;
}

async function loginUser(form, messageBox) {
  const formData = new FormData(form);
  const response = await apiRequest("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: formData.get("email"),
      password: formData.get("password"),
      role: formData.get("role")
    })
  });

  saveSession(response.user);
  form.reset();
  messageBox.textContent = `${response.message} Signed in as ${response.user.role}.`;
}
