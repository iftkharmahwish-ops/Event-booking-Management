document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("organizer-form");
  const resetButton = document.getElementById("organizer-reset");
  const listContainer = document.getElementById("organizer-event-list");
  const messageBox = document.getElementById("organizer-message");

  function renderStats(stats) {
    document.getElementById("organizer-events-count").textContent = stats.totalEvents;
    document.getElementById("organizer-bookings-count").textContent = stats.totalBookings;
    document.getElementById("organizer-revenue-count").textContent = `$${stats.totalRevenue}`;
  }

  async function renderList() {
    const response = await apiRequest("/api/organizer/dashboard");
    const events = response.events;

    renderStats(response.stats);
    listContainer.innerHTML = events.map((event) => `
      <article class="list-item">
        <div class="pill-row">
          <span class="pill">${event.category}</span>
          <span class="pill">${event.status}</span>
        </div>
        <h3>${event.title}</h3>
        <p>${event.description}</p>
        <div class="event-meta">
          <span>${formatDisplayDate(event.date, event.time)}</span>
          <span>${event.venue}</span>
          <span>${event.bookings} bookings</span>
        </div>
        <div class="button-row">
          <button class="btn btn-outline" type="button" data-edit="${event.id}">Edit</button>
        </div>
      </article>
    `).join("");

    listContainer.querySelectorAll("[data-edit]").forEach((button) => {
      button.addEventListener("click", () => {
        const selectedEvent = events.find((item) => item.id === Number(button.dataset.edit));
        Object.entries({
          eventId: selectedEvent.id,
          title: selectedEvent.title,
          category: selectedEvent.category,
          date: selectedEvent.date,
          time: selectedEvent.time,
          venue: selectedEvent.venue,
          price: selectedEvent.price,
          description: selectedEvent.description
        }).forEach(([key, value]) => {
          form.elements[key].value = value;
        });
        messageBox.textContent = `Editing "${selectedEvent.title}". Update the form and save your changes.`;
      });
    });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveEvent(form, messageBox, renderList).catch((error) => {
      messageBox.textContent = error.message;
    });
  });

  resetButton.addEventListener("click", () => {
    form.reset();
    form.elements.eventId.value = "";
    messageBox.textContent = "Form cleared. You can create a fresh event entry now.";
  });

  renderList().catch((error) => {
    messageBox.textContent = error.message;
  });
});

async function saveEvent(form, messageBox, renderList) {
  const formData = new FormData(form);
  const existingId = Number(formData.get("eventId"));
  const payload = {
    title: formData.get("title"),
    category: formData.get("category"),
    date: formData.get("date"),
    time: formData.get("time"),
    venue: formData.get("venue"),
    price: Number(formData.get("price")),
    description: formData.get("description")
  };

  const response = await apiRequest(existingId ? `/api/organizer/events/${existingId}` : "/api/organizer/events", {
    method: existingId ? "PUT" : "POST",
    body: JSON.stringify(payload)
  });

  form.reset();
  form.elements.eventId.value = "";
  messageBox.textContent = response.message;
  await renderList();
}
