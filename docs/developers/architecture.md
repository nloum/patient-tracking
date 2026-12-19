# Architecture

Let's talk about the architecture of this app.

The backend is divided into three layers. The top layer is the API layer which imports Flask. It takes care of API concerns, not core business logic concerns. E.g. it validates schema of requests, authenticates requests, sends back the correct HTTP response codes, etc.

The second layer is the Core Domain layer. The API layer calls into the Core Domain layer; the Core Domain layer does not know about the API layer. The Core Domain layer implements the actual business logic for the application. The Core Domain layer does use the next layer, which is the database layer. But that usage takes place through an interface exposed and implemented by the database layer, which hides our choice of ORM and database engine.

The database layer knows about the ORM and the database connection. It does not implement business logic, but it does support database validation; e.g. if a call is made by the Core Domain layer into the database layer that gets caught by database constraints, the resulting error is raised from the database layer back to the Core Domain layer--but that error is packaged up in a way that adheres to the public interface rule of the database layer that states that the ORM and database engine are internal. In other words, the errors raised by the database layer are not psycopg error objects or SQLAlchemy error objects. They are classes defined in the database layer.

The same is true of errors raised by the Core Domain layer: database error objects are never raised and passed all the way through to the API layer. The API layer should only see error objects from Flask or the Core Domain.

We will use event sourcing in this app, where each write-related HTTP verb (PUT, POST, DELETE) corresponds to an event. The API layer will translate the requests into events which are passed to the core domain. I don't want a lot of ceremony around this, but event sourcing is something that is hard to adopt in a CRUD app once it's established, so this is a choice we're making now. Every event needs to be connected to at most one patient; if this rule can't be kept, a bigger architectural discussion is needed.



The frontend will communicate with the backend via REST as stated in the requirements. We won't have realtime updates in this initial version of the app. The Typescript API client running in the browser will be generated automatically off of Flask.



The information in this app will be HIPAA-protected. So this initial development demo version will include fake, AI-generated content to demonstrate how the app would work. The data will be hardcoded in the app. This data must be kept out of the logs.