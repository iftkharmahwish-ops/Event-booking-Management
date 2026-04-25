document.addEventListener("DOMContentLoaded", () => {
  const page = document.body.dataset.page;

  if (page === "home") {
    initHomePage().catch(handlePageError);
  }

  if (page === "event") {
    initEventDetailsPage().catch(handlePageError);
  }
});

async function initHomePage() {
  const grid = document.getElementById("event-grid");
  const searchInput = document.getElementById("event-search");
  const categoryFilter = document.getElementById("category-filter");
  const response = await apiRequest("/api/events");
  const allEvents = response.events;

  function render() {
    const searchValue = searchInput.value.trim().toLowerCase();
    const categoryValue = categoryFilter.value;
    const filteredEvents = allEvents.filter((event) => {
      const matchesSearch = [event.title, event.category, event.venue]
        .join(" ")
        .toLowerCase()
        .includes(searchValue);
      const matchesCategory = categoryValue === "all" || event.category === categoryValue;
      return matchesSearch && matchesCategory && event.status !== "Disabled";
    });

    grid.innerHTML = filteredEvents.map((event) => `
      <article class="event-card">
        <div class="pill-row">
          <span class="pill">${event.category}</span>
          <span class="pill">${event.status}</span>
        </div>
        <div>
          <h3>${event.title}</h3>
          <p>${event.description}</p>
        </div>
        <div class="event-meta">
          <span>${formatDisplayDate(event.date, event.time)}</span>
          <span>${event.venue}</span>
        </div>
        <div class="price-row">
          <div>
            <small>Ticket price</small>
            <strong>$${event.price}</strong>
          </div>
          <a class="btn btn-outline" href="event-details.html?id=${event.id}">Book Now</a>
        </div>
      </article>
    `).join("");
  }

  searchInput.addEventListener("input", render);
  categoryFilter.addEventListener("change", render);
  render();
}

async function initEventDetailsPage() {
  const params = new URLSearchParams(window.location.search);
  const selectedId = Number(params.get("id")) || 1;
  const summary = document.getElementById("event-summary");
  const bookingForm = document.getElementById("booking-form");
  const bookingMessage = document.getElementById("booking-message");
  const ticketPreview = document.getElementById("ticket-preview");
  const response = await apiRequest(`/api/events/${selectedId}`);
  const event = response.event;

  summary.innerHTML = `
    <span class="eyebrow">${event.category}</span>
    <h1>${event.title}</h1>
    <p>${event.description}</p>
    <div class="feature-list">
      <div><strong>Date:</strong> ${formatDisplayDate(event.date, event.time)}</div>
      <div><strong>Venue:</strong> ${event.venue}</div>
      <div><strong>Price:</strong> $${event.price}</div>
      <div><strong>Bookings:</strong> ${event.bookings}</div>
      <div><strong>Status:</strong> ${event.status}</div>
    </div>
  `;

  bookingForm.addEventListener("submit", (eventObject) => {
    eventObject.preventDefault();
    submitBooking(bookingForm, bookingMessage, ticketPreview, event).catch((error) => {
      bookingMessage.textContent = error.message;
    });
  });
}

async function submitBooking(form, bookingMessage, ticketPreview, event) {
  const formData = new FormData(form);
  const payload = {
    eventId: event.id,
    name: formData.get("name"),
    email: formData.get("email"),
    ticketType: formData.get("ticketType"),
    quantity: Number(formData.get("quantity"))
  };

  const response = await apiRequest("/api/bookings", {
    method: "POST",
    body: JSON.stringify(payload)
  });

  bookingMessage.textContent = `Booking confirmed for ${payload.name}. Confirmation reference: ${response.booking.reference}.`;
  ticketPreview.innerHTML = `
    <span class="eyebrow">Generated ticket</span>
    <h3>${event.title}</h3>
    <p>${payload.name} | ${payload.email}</p>
    <p>${payload.ticketType} Ticket | Quantity: ${payload.quantity}</p>
    <p>${formatDisplayDate(event.date, event.time)} | ${event.venue}</p>
    <p>Confirmation ID: <strong>${response.booking.reference}</strong></p>
  `;
  form.reset();
}

function handlePageError(error) {
  const box = document.querySelector(".message-box");
  if (box) {
    box.textContent = error.message;
  }
}
