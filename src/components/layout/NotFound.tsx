import { Link } from 'react-router';

export default function NotFound() {
  return (
    <section className="section not-found">
      <div className="container">
        <h1>Page not found</h1>
        <p className="lead">This page moved or never existed.</p>
        <div className="actions"><Link className="btn btn-primary" to="/">Back to home</Link></div>
      </div>
    </section>
  );
}
