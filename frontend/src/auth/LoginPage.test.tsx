import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { json, mockFetch } from "../test/fetchMock";
import { AuthProvider } from "./AuthContext";
import LoginPage from "./LoginPage";

function afficher() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AuthProvider>
        <MemoryRouter initialEntries={["/connexion"]}>
          <Routes>
            <Route path="/connexion" element={<LoginPage />} />
            <Route path="/stock" element={<p>page stock</p>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

async function seConnecter() {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Nom d'utilisateur"), "admin");
  await user.type(screen.getByLabelText("Mot de passe"), "secret");
  await user.click(screen.getByRole("button", { name: "Se connecter" }));
}

describe("LoginPage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("affiche le message traduit si les identifiants sont faux", async () => {
    mockFetch({
      "GET /api/auth/me": () => json(401),
      "GET /api/auth/csrf": () => json(204),
      "POST /api/auth/login": () =>
        json(401, {
          code: "IDENTIFIANTS_INVALIDES",
          detail: "Bad credentials",
        }),
    });
    afficher();
    await seConnecter();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nom d'utilisateur ou mot de passe incorrect.",
    );
  });

  it("ouvre le stock après connexion", async () => {
    const fetchMock = mockFetch({
      "GET /api/auth/me": () => json(401),
      "GET /api/auth/csrf": () => json(204),
      "POST /api/auth/login": () =>
        json(200, {
          id: 1,
          username: "admin",
          nomComplet: "Administrateur",
          role: "ADMIN",
        }),
    });
    afficher();
    await seConnecter();
    expect(await screen.findByText("page stock")).toBeInTheDocument();
    const login = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith("/api/auth/login"),
    );
    expect(login?.[1]?.body).toBe('{"username":"admin","password":"secret"}');
  });
});
