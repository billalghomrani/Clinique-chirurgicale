import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthContext";
import LoginPage from "../auth/LoginPage";
import RequireAuth from "../auth/RequireAuth";
import { json, mockFetch } from "../test/fetchMock";
import AppLayout from "./AppLayout";

describe("AppLayout", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("après déconnexion, l'utilisateur suivant arrive sur le stock et non sur la page du précédent", async () => {
    mockFetch({
      "GET /api/auth/me": () =>
        json(200, {
          id: 1,
          username: "admin",
          nomComplet: "Admin",
          role: "ADMIN",
        }),
      "POST /api/auth/logout": () => json(204),
      "GET /api/auth/csrf": () => json(204),
      "POST /api/auth/login": () =>
        json(200, {
          id: 2,
          username: "prep",
          nomComplet: "Prép",
          role: "PREPARATEUR",
        }),
    });
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <AuthProvider>
          <MemoryRouter initialEntries={["/parametres/utilisateurs"]}>
            <Routes>
              <Route path="/connexion" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<AppLayout />}>
                  <Route path="/stock" element={<p>page stock</p>} />
                  <Route
                    path="/parametres/utilisateurs"
                    element={<p>page utilisateurs</p>}
                  />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    expect(await screen.findByText("page utilisateurs")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Se déconnecter" }));
    await user.type(await screen.findByLabelText("Nom d'utilisateur"), "prep");
    await user.type(screen.getByLabelText("Mot de passe"), "secret");
    await user.click(screen.getByRole("button", { name: "Se connecter" }));
    expect(await screen.findByText("page stock")).toBeInTheDocument();
  });
});
