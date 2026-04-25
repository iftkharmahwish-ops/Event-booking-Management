document.addEventListener("DOMContentLoaded", () => {
  const userTableBody = document.getElementById("user-table-body");
  const eventTableBody = document.getElementById("event-table-body");

  async function renderOverview() {
    const response = await apiRequest("/api/admin/overview");
    const users = response.users;
    const events = response.events;

    document.getElementById("admin-users-count").textContent = response.stats.totalUsers;
    document.getElementById("admin-events-count").textContent = response.stats.activeEvents;
    document.getElementById("admin-bookings-count").textContent = response.stats.totalBookings;

    userTableBody.innerHTML = users.map((user) => `
      <tr>
        <td>${user.name}</td>
        <td>${user.email}</td>
        <td>${user.role}</td>
        <td>${user.status}</td>
        <td><button class="btn btn-outline" type="button" data-user="${user.id}">${user.status === "Active" ? "Block" : "Activate"}</button></td>
      </tr>
    `).join("");

    eventTableBody.innerHTML = events.map((event) => `
      <tr>
        <td>${event.title}</td>
        <td>${formatDisplayDate(event.date, event.time)}</td>
        <td>${event.bookings}</td>
        <td>${event.status}</td>
        <td><button class="btn btn-outline" type="button" data-event="${event.id}">${event.status === "Disabled" ? "Approve" : "Disable"}</button></td>
      </tr>
    `).join("");

    userTableBody.querySelectorAll("[data-user]").forEach((button) => {
      button.addEventListener("click", async () => {
        const selectedUser = users.find((user) => user.id === Number(button.dataset.user));
        const nextStatus = selectedUser.status === "Active" ? "Blocked" : "Active";
        await apiRequest(`/api/admin/users/${selectedUser.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus })
        });
        renderOverview().catch(console.error);
      });
    });

    eventTableBody.querySelectorAll("[data-event]").forEach((button) => {
      button.addEventListener("click", async () => {
        const selectedEvent = events.find((event) => event.id === Number(button.dataset.event));
        const nextStatus = selectedEvent.status === "Disabled" ? "Approved" : "Disabled";
        await apiRequest(`/api/admin/events/${selectedEvent.id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus })
        });
        renderOverview().catch(console.error);
      });
    });
  }

  renderOverview().catch(console.error);
});
